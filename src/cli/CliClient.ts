/**
 * Driver of the batch (command line) mode inside the client process.
 *
 * @remarks
 * Sequence: get the options, get the project description, restore the
 * viewer state, build the offscreen scene, ask the reader node to read
 * the file, wait for the structure to be drawn and save the image.
 * Any failure is reported to the main process that terminates the run.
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
import {useConfigStore} from "@/stores/configStore";
import {askNode, receiveProjectUI} from "@/services/RoutesClient";
import {CliScene, type CliNodeIds} from "./CliScene";
import type {CliRenderOptions, CliSaveResult, CliViewerOptions} from "./CliTypes";
import type {ClientProjectInfo} from "@/types/NodeInfo";
import type {CtrlParams} from "@/types";

/** Node types used by the batch mode (as in `ProjectManager.allNodes`) */
const NODE_TYPE = {
    reader: "structure-reader",
    draw: "draw-structure",
    unit: "draw-unit-cell",
    polyhedra: "draw-polyhedra",
    viewer: "viewer-3d"
} as const;

/** Node ids used when the project does not describe them */
const DEFAULT_IDS: CliNodeIds = {draw: "draw", unit: "unit", polyhedra: "polyhedra"};

/** Maximum time allowed to the structure computation (milliseconds) */
const DRAW_TIMEOUT = 120_000;
/** Maximum time allowed to receive the project description (milliseconds) */
const PROJECT_TIMEOUT = 20_000;

/**
 * Get a readable message from an unknown error
 *
 * @param error - The error to be described
 * @returns The error message
 */
export const errorMessage = (error: unknown): string =>
    error instanceof Error ? error.message : String(error);

/**
 * Report an error to the main process
 *
 * @param message - The error message
 */
const failed = (message: string): void => {

    window.electron.ipcRenderer.send("CLI:failed", {message});
};

/**
 * Print a message on the main process console
 *
 * @param message - The message
 */
const trace = (message: string): void => {

    window.electron.ipcRenderer.send("CLI:log", {message});
};

/**
 * Wait for the project description sent by the main process
 *
 * @returns The project description
 */
const waitProject = async (): Promise<ClientProjectInfo> => {

    return new Promise<ClientProjectInfo>((resolve, reject) => {

        const timer = setTimeout(() => {
            reject(Error("the main process did not send the project description"));
        }, PROJECT_TIMEOUT);

        receiveProjectUI((info: ClientProjectInfo) => {
            clearTimeout(timer);
            resolve(info);
        });

        window.electron.ipcRenderer.send("SYSTEM:project");
    });
};

/**
 * Find the id of the first node of the given type
 *
 * @param info - The project description
 * @param type - The node type to search
 * @returns The node id or an empty string
 */
const nodeIdOf = (info: ClientProjectInfo, type: string): string => {

    for(const id of Object.keys(info)) {
        if(info[id].type === type) return id;
    }
    return "";
};

/**
 * Apply the command line viewer overrides to the configuration store
 *
 * @param viewer - The overrides coming from the command line
 */
const applyViewerOptions = (viewer: CliViewerOptions): void => {

    const configStore = useConfigStore();

    if(viewer.background !== undefined) configStore.scene.background = viewer.background;
    if(viewer.depthCueing !== undefined) configStore.scene.depthCueing = viewer.depthCueing;
    if(viewer.depthNear !== undefined) configStore.scene.depthNear = viewer.depthNear;
    if(viewer.depthFar !== undefined) configStore.scene.depthFar = viewer.depthFar;

    if(viewer.ambientColor !== undefined) configStore.lights.ambientColor = viewer.ambientColor;
    if(viewer.ambientIntensity !== undefined) {
        configStore.lights.ambientIntensity = viewer.ambientIntensity;
    }
    if(viewer.directionalIntensity !== undefined) {
        configStore.lights.directional1Intensity = viewer.directionalIntensity;
        configStore.lights.directional2Intensity = viewer.directionalIntensity;
        configStore.lights.directional3Intensity = viewer.directionalIntensity;
    }
};

/**
 * Restore the viewer state saved in the project
 *
 * @param viewerId - Id of the viewer node (may be empty)
 * @param options - The batch mode options
 */
const restoreViewer = async (viewerId: string, options: CliRenderOptions): Promise<void> => {

    if(viewerId !== "") {
        const status: CtrlParams = await askNode(viewerId, "init");
        const rawStatus = status.rawStatus;
        if(typeof rawStatus === "string" && rawStatus !== "") {
            useConfigStore().restoreState(rawStatus);
        }
    }
    applyViewerOptions(options.viewer);
};

/**
 * Read the structure file through the reader node
 *
 * @param readerId - Id of the structure reader node
 * @param options - The batch mode options
 * @returns The response of the reader node
 * @throws Error.
 * If the file cannot be read or an auxiliary file fails
 */
const readStructure = async (readerId: string, options: CliRenderOptions): Promise<CtrlParams> => {

    const response = await askNode(readerId, "read", {
        format: options.format,
        fileToRead: options.inputFile,
        atomsTypes: options.atomsTypes,
        useBohr: options.useBohr
    });
    if(response.error) throw Error(String(response.error));

    if(options.auxFile !== "") {
        trace(`Reading auxiliary file "${options.auxFile}"`);
        const aux = await askNode(readerId, "aux", {
            format: options.format,
            auxFileToRead: options.auxFile
        });
        if(aux.error) throw Error(String(aux.error));
    }

    if(options.step > 1) {
        trace(`Selecting step ${options.step}`);
        const step = await askNode(readerId, "step", {step: options.step});
        if(step.error) throw Error(String(step.error));
    }
    return response;
};

/**
 * Run the batch mode
 *
 * @throws Error.
 * If any step of the rendering fails
 */
export const startCliClient = async (): Promise<void> => {

    // > Options and project
    const options = await askNode("CLI", "options") as unknown as CliRenderOptions;
    if(!options?.inputFile) throw Error("the main process did not send the rendering options");

    trace(`Reading "${options.inputFile}" as "${options.format}"`);

    const info = await waitProject();

    const readerId = nodeIdOf(info, NODE_TYPE.reader);
    if(readerId === "") throw Error("the project has no structure reader node");

    const ids: CliNodeIds = {
        draw: nodeIdOf(info, NODE_TYPE.draw) || DEFAULT_IDS.draw,
        unit: nodeIdOf(info, NODE_TYPE.unit) || DEFAULT_IDS.unit,
        polyhedra: nodeIdOf(info, NODE_TYPE.polyhedra) || DEFAULT_IDS.polyhedra
    };

    // > Viewer state
    await restoreViewer(nodeIdOf(info, NODE_TYPE.viewer), options);

    // > Scene
    const scene = await CliScene.create(ids, options);

    try {
        // > Structure
        await readStructure(readerId, options);

        const drawn = await scene.waitForDraw(DRAW_TIMEOUT);
        if(!drawn) {
            throw Error("the structure has not been drawn. " +
                        "Check --reader, --input_file and the pipeline options");
        }

        // > Still image or movie
        if(options.movie) {

            const {frames, fps} = options.movie;
            trace(`Rendering ${frames} frames at ${fps} fps`);
            const buffer = await scene.movie();
            if(buffer.byteLength < 1000) throw Error("the encoded movie is empty");

            trace("Movie encoded, writing the file");
            const result = await window.electron.ipcRenderer
                                    .invoke("CLI:save", {buffer}) as CliSaveResult;
            if(result?.error) throw Error(result.error);

            trace("Movie written");
            return;
        }

        const dataURI = await scene.snapshot();
        if(dataURI.length < 100) throw Error("the rendered image is empty");

        const result = await window.electron.ipcRenderer
                                .invoke("CLI:save", {dataURI}) as CliSaveResult;
        if(result?.error) throw Error(result.error);

        trace("Image written");
    }
    finally {
        scene.close();
    }
};

/**
 * Start the batch mode, reporting any error to the main process
 */
export const runCliClient = (): void => {

    startCliClient().catch((error: unknown) => {
        failed(errorMessage(error));
    });
};