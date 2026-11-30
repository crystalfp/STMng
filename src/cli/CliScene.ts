/**
 * Offscreen scene used by the batch (command line) mode.
 *
 * @remarks
 * It contains the same renderers used by the interactive viewer, wired
 * to the same node channels, but the scene is rendered by its own
 * `WebGLRenderer` at exactly the requested pixel size and with an
 * optional transparent background.
 *
 * To support a new graphical node in the batch mode add its renderer
 * here: one `init` request, one channel subscription and one call in
 * `finalize()`.
 *
 * @packageDocumentation
 *
 * Copyright 2026 Mario Valle
 *
 * This file is part of STMng.
 *
 * STMng is free software: you can redistribute it and/or modify
 * it under the terms of the version 3 of the GNU General Public License
 * as published by the Free Software Foundation.
 *
 * STMng is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with STMng. If not, see https://gnu.org/licenses/ .
 */
import {Box3, Color, Fog, OrthographicCamera, PerspectiveCamera, Scene,
        Sphere, Vector3, WebGLRenderer, type Camera} from "three";
import {Output, BufferTarget, CanvasSource, type VideoCodec,
        Mp4OutputFormat, MkvOutputFormat, WebMOutputFormat, Quality} from "mediabunny";
import {sm} from "@/services/SceneManager";
import {askNode, receiveFromNodeForRendering, receivePolyhedraFromNode,
        receiveVerticesFromNode} from "@/services/RoutesClient";
import {DrawStructureRenderer} from "@/renderers/DrawStructureRenderer";
import {DrawUnitCellRenderer} from "@/renderers/DrawUnitCellRenderer";
import {DrawPolyhedraRenderer} from "@/renderers/DrawPolyhedraRenderer";
import type {ColoringType, CtrlParams, StructureRenderInfo} from "@/types";
import type {CliRenderOptions} from "./CliTypes";

// > Constants of the unit cell renderer (as in DrawUnitCellCtrl.vue)
const BASE_LINE_WIDTH = 0.05;
const LINE_WIDTH_INCREMENT = 0.005;

/** Ids of the nodes the batch mode knows how to draw */
export interface CliNodeIds {

    /** Structure rendering node */
    draw: string;
    /** Unit cell node */
    unit: string;
    /** Polyhedra node */
    polyhedra: string;
}

/**
 * Wait for the next animation frame (or a short time if frames are stopped)
 *
 * @returns A promise resolved at the next frame
 */
const nextFrame = async (): Promise<void> => {

    await new Promise<void>((resolve) => {

        let done = false;
        const finish = (): void => {
            if(done) return;
            done = true;
            resolve();
        };
        requestAnimationFrame(() => {finish();});
        setTimeout(finish, 250);
    });
};

/** The scene rendered by the batch mode */
export class CliScene {

    private readonly options: CliRenderOptions;
    private readonly renderer: WebGLRenderer;
    private readonly camera: PerspectiveCamera | OrthographicCamera;
    private readonly scene: Scene;
    private readonly structureRenderer: DrawStructureRenderer;
    private readonly unitRenderer: DrawUnitCellRenderer;
    private readonly polyhedraRenderer: DrawPolyhedraRenderer;

    /** State of the drawing node */
    private readonly drawStatus: CtrlParams;
    /** State of the unit cell node */
    private readonly unitStatus: CtrlParams;
    /** State of the polyhedra node */
    private readonly polyhedraStatus: CtrlParams;

    /** Basis vectors of the displayed cell */
    private cellBasis: number[] = [0, 0, 0, 0, 0, 0, 0, 0, 0];

    /** Resolve the pending waitForDraw() */
    private resolveDrawn: (() => void) | undefined;
    /** True when the structure has been drawn at least once */
    private drawn = false;
    /** Set to true to stop the animate loop */
    private stopped = false;

    /**
     * Create the scene and the offscreen renderer
     *
     * @param ids - Ids of the graphical nodes to be drawn
     * @param options - The batch mode rendering options
     */
    private constructor(ids: CliNodeIds, options: CliRenderOptions) {

        this.options = options;

        // > Renderer
        this.renderer = new WebGLRenderer({
            antialias: options.antialiasing,
            alpha: true,
            preserveDrawingBuffer: true,
            powerPreference: "high-performance"
        });
        this.renderer.setPixelRatio(1);
        this.renderer.setSize(options.width, options.height, false);
        this.renderer.domElement.style.width = `${options.width}px`;
        this.renderer.domElement.style.height = `${options.height}px`;
        this.renderer.domElement.style.display = "block";
        document.body.style.margin = "0";
        document.body.style.overflow = "hidden";
        document.body.append(this.renderer.domElement);

        // > Scene (shared with the graphical nodes)
        this.scene = sm.createScene();

        // > Camera
        const aspect = options.width/options.height;
        this.camera = options.cameraType === "perspective" ?
                            new PerspectiveCamera(options.fov, aspect, 0.01, 100_000) :
                            new OrthographicCamera(-aspect, aspect, 1, -1, 0.01, 100_000);
        this.camera.position.set(5, 3, 5);
        this.camera.lookAt(new Vector3(0, 0, 0));

        // > Node states (they already contain the command line values)
        this.drawStatus = {};
        this.unitStatus = {};
        this.polyhedraStatus = {};

        // > Graphical renderers
        this.structureRenderer = new DrawStructureRenderer(ids.draw, 4, 0.5, 0.6);
        this.unitRenderer = new DrawUnitCellRenderer(ids.unit);
        this.polyhedraRenderer = new DrawPolyhedraRenderer(ids.polyhedra);
    }

    /**
     * Create the scene and connect it to the nodes
     *
     * @param ids - Ids of the graphical nodes to be drawn
     * @param options - The batch mode rendering options
     * @returns The connected scene
     */
    static async create(ids: CliNodeIds, options: CliRenderOptions): Promise<CliScene> {

        const out = new CliScene(ids, options);
        await out.connect(ids);
        return out;
    }

    /**
     * Get the node states and subscribe to the node output
     *
     * @param ids - Ids of the graphical nodes to be drawn
     */
    private async connect(ids: CliNodeIds): Promise<void> {

        // > Node states
        const [draw, unit, polyhedra] = await Promise.all([
            askNode(ids.draw, "init"),
            askNode(ids.unit, "init"),
            askNode(ids.polyhedra, "init")
        ]);
        Object.assign(this.drawStatus, draw);
        Object.assign(this.unitStatus, unit);
        Object.assign(this.polyhedraStatus, polyhedra);

        // > Lights, using the configuration store values
        sm.createLights();

        // > Background
        this.applyBackground();

        // > Structure
        this.structureRenderer.adjustMaterials(this.number("drawQuality", 4),
                                                this.number("drawRoughness", 0.5),
                                                this.number("drawMetalness", 0.6));

        receiveFromNodeForRendering(ids.draw, "structure", (info: StructureRenderInfo) => {
            this.drawStructure(info);
        });

        // > Unit cell
        receiveVerticesFromNode(ids.unit, "cell", (vertices: number[]) => {
            this.drawUnitCell(vertices, false);
        });
        receiveVerticesFromNode(ids.unit, "supercell", (vertices: number[]) => {
            this.drawUnitCell(vertices, true);
        });
        receiveVerticesFromNode(ids.unit, "vectors", (vertices: number[]) => {
            this.drawBasisVectors(vertices);
        });

        // > Polyhedra
        receivePolyhedraFromNode(ids.polyhedra, "vertices",
                                 (vertices: number[][], centerAtomsColor: string[]) => {
            this.drawPolyhedra(vertices, centerAtomsColor);
        });
    }

    /**
     * Read a state field as a number
     *
     * @param key - The field name in the drawing node state
     * @param defaultValue - The value used when the field is missing
     * @returns The value
     */
    private number(key: string, defaultValue: number): number {

        const value = this.drawStatus[key];
        return typeof value === "number" ? value : defaultValue;
    }

    /**
     * Read a state field as a boolean
     *
     * @param key - The field name in the drawing node state
     * @param defaultValue - The value used when the field is missing
     * @returns The value
     */
    private boolean(key: string, defaultValue: boolean): boolean {

        const value = this.drawStatus[key];
        return typeof value === "boolean" ? value : defaultValue;
    }

    /**
     * Read a state field as a string
     *
     * @param key - The field name in the drawing node state
     * @param defaultValue - The value used when the field is missing
     * @returns The value
     */
    private text(key: string, defaultValue: string): string {

        const value = this.drawStatus[key];
        return typeof value === "string" ? value : defaultValue;
    }

    /**
     * Set the scene background, transparent or coloured
     */
    private applyBackground(): void {

        const {viewer, transparent} = this.options;

        const background = viewer.background ?? "#90CEEC";
        // eslint-disable-next-line unicorn/no-null
        this.scene.background = transparent ? null : new Color(background);

        if(viewer.depthCueing) {
            this.scene.fog = new Fog(new Color(background),
                                     viewer.depthNear ?? 10, viewer.depthFar ?? 50);
        }
        else {
            // eslint-disable-next-line unicorn/no-null
            this.scene.fog = null;
        }
    }

    /**
     * Draw the structure received from the drawing node
     *
     * @param info - The structure to be drawn
     */
    private drawStructure(info: StructureRenderInfo): void {

        if(info.atoms.length === 0) return;

        this.cellBasis = [...info.cell.basis];

        const drawKind = this.text("drawKind", "ball-and-stick");
        const bondRadius = this.number("bondsRadiusMultiplier", 1);
        const sphereRadius = this.number("spheresRadiusMultiplier", 1);
        const atomColoring = this.text("atomColoring", "type") as ColoringType;

        this.structureRenderer.drawStructure(info, drawKind,
                                             this.boolean("shadedBonds", false),
                                             this.boolean("showBondsStrengths", false),
                                             atomColoring,
                                             this.text("monochromeColor", "#888888"),
                                             bondRadius, sphereRadius);
        this.structureRenderer.drawLabels(info, this.boolean("showLabels", true),
                                          drawKind, this.text("labelKind", "symbol"),
                                          bondRadius, sphereRadius);
        this.structureRenderer.setVisibility(this.boolean("showAtoms", true),
                                             this.boolean("showBonds", true),
                                             this.boolean("showLabels", true));

        this.setDrawn();
    }

    /**
     * Draw the unit cell or the supercell
     *
     * @param vertices - The 24 coordinates of the cell parallelepiped
     * @param isSupercell - True for the supercell
     */
    private drawUnitCell(vertices: number[], isSupercell: boolean): void {

        const colorKey = isSupercell ? "supercellColor" : "lineColor";
        const dashedKey = isSupercell ? "dashedSupercell" : "dashedLine";
        const visibleKey = isSupercell ? "showSupercell" : "showUnitCell";

        const color = typeof this.unitStatus[colorKey] === "string" ?
                            this.unitStatus[colorKey] as string :
                            (isSupercell ? "#16A004" : "#0000FF");
        const visible = typeof this.unitStatus[visibleKey] === "boolean" ?
                            this.unitStatus[visibleKey] as boolean : !isSupercell;
        const dashed = typeof this.unitStatus[dashedKey] === "boolean" ?
                            this.unitStatus[dashedKey] as boolean : false;
        const lineWidth = typeof this.unitStatus.lineWidth === "number" ?
                            this.unitStatus.lineWidth as number : 0;

        if(lineWidth === 0) {
            this.unitRenderer.drawCell(vertices, color, dashed, visible, isSupercell);
        }
        else {
            const extra = isSupercell ? 0 : LINE_WIDTH_INCREMENT;
            this.unitRenderer.drawFatCell(vertices, color, visible,
                                          lineWidth*BASE_LINE_WIDTH + extra, isSupercell);
        }
    }

    /**
     * Draw the crystallographic basis vectors
     *
     * @param vertices - The 12 coordinates of the three vectors
     */
    private drawBasisVectors(vertices: number[]): void {

        const showVectors = typeof this.unitStatus.showBasisVectors === "boolean" ?
                                this.unitStatus.showBasisVectors as boolean : false;
        const lineWidth = typeof this.unitStatus.lineWidth === "number" ?
                                this.unitStatus.lineWidth as number : 0;
        const width = lineWidth === 0 ? 0 : lineWidth*BASE_LINE_WIDTH + 2*LINE_WIDTH_INCREMENT;

        this.unitRenderer.drawBasisVectors(showVectors, width, vertices);
    }

    /**
     * Draw the coordination polyhedra
     *
     * @param vertices - The polyhedra vertices
     * @param centerAtomsColor - Colour of the central atom of each polyhedron
     */
    private drawPolyhedra(vertices: number[][], centerAtomsColor: string[]): void {

        const show = typeof this.polyhedraStatus.showPolyhedra === "boolean" ?
                            this.polyhedraStatus.showPolyhedra as boolean : true;
        const byCenter = typeof this.polyhedraStatus.colorByCenterAtom === "boolean" ?
                            this.polyhedraStatus.colorByCenterAtom as boolean : true;
        const opacity = typeof this.polyhedraStatus.opacityByCenterAtom === "number" ?
                            this.polyhedraStatus.opacityByCenterAtom as number : 0.5;
        const color = typeof this.polyhedraStatus.color === "string" ?
                            this.polyhedraStatus.color as string : "#FFFFFF80";

        this.polyhedraRenderer.formatPolyhedraData(vertices, centerAtomsColor);
        if(byCenter) this.polyhedraRenderer.changeOpacity(opacity);
        else this.polyhedraRenderer.changeColor(color);
        this.polyhedraRenderer.drawPolyhedra(byCenter, show);
    }

    /**
     * Record that something has been drawn
     */
    private setDrawn(): void {

        this.drawn = true;
        if(!this.resolveDrawn) return;
        const resolve = this.resolveDrawn;
        this.resolveDrawn = undefined;
        resolve();
    }

    /**
     * Wait until the structure has been drawn
     *
     * @param timeoutMs - Maximum time to wait
     * @returns True if something has been drawn
     */
    async waitForDraw(timeoutMs: number): Promise<boolean> {

        if(this.drawn) return true;

        return new Promise<boolean>((resolve) => {

            const timer = setTimeout(() => {
                this.resolveDrawn = undefined;
                resolve(false);
            }, timeoutMs);

            this.resolveDrawn = () => {
                clearTimeout(timer);
                resolve(true);
            };
        });
    }

    /**
     * Compute the bounding box of the visible objects
     *
     * @returns The box or undefined if the scene is empty
     */
    private sceneBox(): Box3 | undefined {

        const box = new Box3();
        this.scene.updateMatrixWorld(true);
        this.scene.traverse((object) => {
            if(!object.visible) return;
            const geometry = (object as unknown as {geometry?: {boundingBox?: Box3 | null}}).geometry;
            if(!geometry) return;
            const objectBox = new Box3().setFromObject(object);
            if(!objectBox.isEmpty()) box.union(objectBox);
        });
        return box.isEmpty() ? undefined : box;
    }

    /**
     * Geometry used to frame the scene content
     */
    private framing(): {box: Box3; center: Vector3; radius: number; target: Vector3} | undefined {

        const box = this.sceneBox();
        if(!box) return undefined;

        const size = box.getSize(new Vector3());
        if(Math.max(size.x, size.y, size.z) < 1e-6) box.expandByScalar(1);

        const center = box.getCenter(new Vector3());
        const radius = box.getBoundingSphere(new Sphere()).radius;
        const target = this.options.cameraLookAt ?
                            new Vector3(...this.options.cameraLookAt) : center.clone();
        return {box, center, radius, target};
    }

    /**
     * Direction from the structure toward the camera
     *
     * @param target - Point the camera looks at
     * @returns The normalized direction
     */
    private baseDirection(target: Vector3): Vector3 {

        const {options} = this;
        let direction = new Vector3(5, 3, 5).normalize();

        const view = options.view ?? "";
        if(view !== "") {

            const sign = view.startsWith("-") ? -1 : 1;
            const axis = view.replace(/^[+-]/u, "");
            const cell = this.cellDirection(axis);
            if(cell) {
                direction = cell.multiplyScalar(sign);
            }
            else {
                switch(axis) {
                    case "x": direction = new Vector3(sign, 0, 0); break;
                    case "y": direction = new Vector3(0, sign, 0); break;
                    case "z": direction = new Vector3(0, 0, sign); break;
                    default: break;
                }
            }
        }
        if(options.cameraPosition) {
            const explicit = new Vector3(...options.cameraPosition).sub(target);
            if(explicit.lengthSq() > 1e-12) direction = explicit.normalize();
        }
        return direction;
    }

    /**
     * Place the camera along the given direction so that the whole content
     * is inside the frame, with the requested margin and magnification
     *
     * @param framing - Scene geometry
     * @param direction - Direction from the structure toward the camera
     */
    private placeCamera(framing: {box: Box3; center: Vector3; radius: number; target: Vector3},
                        direction: Vector3): void {

        const {options} = this;
        const {box, center, radius, target} = framing;
        const aspect = options.width/options.height;
        const zoom = Math.max(0.01, options.zoom);
        const margin = Math.max(0.1, options.margin);

        // > Camera frame: right and up of the image plane
        const reference = Math.abs(direction.y) > 0.99 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0);
        const right = new Vector3().crossVectors(reference, direction).normalize();
        const up = new Vector3().crossVectors(direction, right).normalize();

        // > Content corners in the camera frame: u = horizontal, v = vertical,
        //   w = distance from the centre toward the camera
        const frame: [u: number, v: number, w: number][] = [];
        for(const px of [box.min.x, box.max.x]) {
            for(const py of [box.min.y, box.max.y]) {
                for(const pz of [box.min.z, box.max.z]) {
                    const corner = new Vector3(px, py, pz).sub(center);
                    frame.push([corner.dot(right), corner.dot(up), corner.dot(direction)]);
                }
            }
        }

        if(this.camera instanceof PerspectiveCamera) {

            const vFov = this.camera.fov*Math.PI/180;
            const tanV = Math.tan(vFov/2);
            const tanH = tanV*aspect;

            // Distance for which the most demanding corner is on the frame border
            let distance = 0;
            for(const [u, v, w] of frame) {
                distance = Math.max(distance, Math.abs(v)/tanV + w, Math.abs(u)/tanH + w);
            }
            distance = Math.max(distance, 1e-3)*margin/zoom;

            if(options.cameraPosition) this.camera.position.set(...options.cameraPosition);
            else this.camera.position.copy(center).add(direction.clone().multiplyScalar(distance));

            this.camera.near = Math.max(distance*1e-4, 1e-3);
            this.camera.far = distance + radius*4;
        }
        else {

            // Half sizes of the view volume in world units
            let halfHeight = 0;
            let halfWidth = 0;
            for(const [u, v] of frame) {
                halfHeight = Math.max(halfHeight, Math.abs(v));
                halfWidth  = Math.max(halfWidth, Math.abs(u));
            }
            const halfView = Math.max(halfHeight, halfWidth/aspect, 1e-6)*margin/zoom;

            this.camera.top = halfView;
            this.camera.bottom = -halfView;
            this.camera.left = -halfView*aspect;
            this.camera.right = halfView*aspect;

            if(options.cameraPosition) this.camera.position.set(...options.cameraPosition);
            else this.camera.position.copy(center).add(direction.clone().multiplyScalar(radius*2 + 1));

            this.camera.near = 0.01;
            this.camera.far = radius*8 + 10;
        }

        this.camera.lookAt(target);
        this.camera.updateProjectionMatrix();
    }

    /**
     * Point the camera at the scene content
     *
     * @returns False if there is nothing to frame
     */
    private fitCamera(): boolean {

        const framing = this.framing();
        if(!framing) return false;
        this.placeCamera(framing, this.baseDirection(framing.target));
        return true;
    }

    /**
     * Axis the camera turns around while rendering a movie
     *
     * @param direction - Direction from the structure toward the camera
     * @returns The normalized rotation axis
     */
    private orbitAxis(direction: Vector3): Vector3 {

        const axis = this.options.movie?.axis ?? "up";

        const cell = this.cellDirection(axis);
        if(cell) return cell;

        switch(axis) {
            case "x": return new Vector3(1, 0, 0);
            case "y": return new Vector3(0, 1, 0);
            case "z": return new Vector3(0, 0, 1);
            default: break;
        }

        // "up": vertical axis of the image, so the structure spins like on a
        // turntable whatever the view direction is
        const reference = Math.abs(direction.y) > 0.99 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0);
        const up = reference.clone().sub(direction.clone().multiplyScalar(reference.dot(direction)));
        return up.lengthSq() < 1e-8 ? new Vector3(0, 1, 0) : up.normalize();
    }

    /**
     * Normalized direction of a cell axis
     *
     * @param axis - One of a, b, c
     * @returns The direction or undefined if the cell is not available
     */
    private cellDirection(axis: string): Vector3 | undefined {

        const idx = "abc".indexOf(axis);
        if(idx < 0) return undefined;

        const vector = new Vector3(this.cellBasis[idx*3],
                                   this.cellBasis[idx*3+1],
                                   this.cellBasis[idx*3+2]);
        if(vector.lengthSq() < 1e-12) return undefined;
        return vector.normalize();
    }

    /**
     * Let the labels and the materials settle, then render
     *
     * @returns The rendered image as a data URL
     */
    async snapshot(): Promise<string> {

        // Fonts must be ready for the atom labels
        await document.fonts.ready.catch(() => undefined);

        this.fitCamera();

        // A few frames to let the text geometry be computed
        for(let i=0; i < 3; ++i) {
            this.updateLabels();
            this.renderer.render(this.scene, this.camera);
            await nextFrame();
        }

        if(this.options.waitMs > 0) {
            await new Promise<void>((resolve) => {setTimeout(resolve, this.options.waitMs);});
        }

        this.updateLabels();
        this.renderer.render(this.scene, this.camera);
        return this.renderer.domElement.toDataURL("image/png");
    }

    /**
     * Render a movie of the structure turning around the selected axis
     *
     * @returns The encoded movie as a buffer
     * @throws Error.
     * If the movie options are missing or nothing can be encoded
     */
    async movie(): Promise<ArrayBuffer> {

        const movie = this.options.movie;
        if(!movie) throw Error("no movie options");

        await document.fonts.ready.catch(() => undefined);

        const framing = this.framing();
        if(!framing) throw Error("nothing to render");

        const base = this.baseDirection(framing.target);
        const axis = this.orbitAxis(base);

        // Encoder: same formats as the CaptureMovie service of the GUI
        const extension = `.${movie.extension}`;
        const oddDimensions = this.options.width % 2 === 1 || this.options.height % 2 === 1;
        let formatter: WebMOutputFormat | Mp4OutputFormat | MkvOutputFormat;
        let codec: VideoCodec = "avc";
        switch(extension) {
            case ".webm":
                formatter = new WebMOutputFormat({appendOnly: true});
                codec = "vp9";
                break;
            case ".mp4":
                formatter = new Mp4OutputFormat({fastStart: "in-memory"});
                if(oddDimensions) codec = "vp9";
                break;
            case ".mkv":
                formatter = new MkvOutputFormat();
                if(oddDimensions) codec = "vp9";
                break;
            default:
                throw Error(`movie extension "${extension}" is not supported`);
        }

        const out = new Output({format: formatter, target: new BufferTarget()});
        const source = new CanvasSource(this.renderer.domElement, {
            codec,
            quality: new Quality("high")
        });
        out.addVideoTrack(source, {frameRate: movie.fps});

        // Warm up: the first frames are used to build the text geometry
        this.fitCamera();
        for(let i=0; i < 3; ++i) {
            this.updateLabels();
            this.renderer.render(this.scene, this.camera);
            await nextFrame();
        }

        const frameDuration = 1/movie.fps;
        const total = movie.frames;
        let timestamp = 0;

        await out.start();
        for(let i=0; i < total; ++i) {

            // Ping-pong: the second half of the frames walks the angle back
            const index = movie.pingpong && i >= total/2 ? total - 1 - i : i;
            const angle = (movie.rotation*Math.PI/180)*(index/total);

            const direction = base.clone().applyAxisAngle(axis, angle);
            this.placeCamera(framing, direction);
            this.updateLabels();
            this.renderer.render(this.scene, this.camera);

            await source.add(timestamp, frameDuration);
            timestamp += frameDuration;
        }
        await out.finalize();

        if(!out.target.buffer) throw Error("invalid movie buffer");
        return out.target.buffer;
    }

    /**
     * Update the orientation of the atom labels
     */
    private updateLabels(): void {

        const labels = this.scene.getObjectByName("AtomLabels") as
                            unknown as {update?: (camera: Camera) => void} | undefined;
        labels?.update?.(this.camera);
    }

    /**
     * Stop the scene
     */
    close(): void {

        this.stopped = true;
        this.renderer.dispose();
        this.renderer.domElement.remove();
    }

    /**
     * True when the scene has been closed
     *
     * @returns The closed status
     */
    get isClosed(): boolean {
        return this.stopped;
    }
}