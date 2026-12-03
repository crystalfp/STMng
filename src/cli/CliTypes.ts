/**
 * Types shared between the main process and the client side of the
 * command line (batch) mode.
 *
 * @remarks Only types are defined here, so this file can be imported
 * from both processes without pulling in any Electron code.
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

/**
 * Everything the client side needs to read the structure,
 * to setup the scene and to render the image.
 */
export interface CliRenderOptions {

    /** File to be read */
    inputFile: string;
    /** Auxiliary file to be read */
    auxFile: string;
    /** Reader format name (as accepted by the StructureReader node) */
    format: string;
    /** Step of a trajectory to be displayed (1 based) */
    step: number;
    /** Atom types to associate to the structure (space separated) */
    atomsTypes: string;
    /** The file coordinates are in Bohr units */
    useBohr: boolean;
    /** Read also hydrogen atoms (PDB only) */
    readHydrogen: boolean;

    /** Width of the output image */
    width: number;
    /** Height of the output image */
    height: number;
    /** Render a transparent background */
    transparent: boolean;
    /** Antialiasing in the offscreen render */
    antialiasing: boolean;
    /** Extra time to wait for the scene to settle (milliseconds) */
    waitMs: number;

    /** Camera type */
    cameraType: "orthographic" | "perspective";
    /** Vertical field of view (perspective camera only) */
    fov: number;
    /** Preset view direction: "", "+x", "-x", "+y", "-y", "+z", "-z", "+a", "-a", "+b", "-b", "+c", "-c" */
    view: string;
    /** Explicit camera position */
    cameraPosition?: [x: number, y: number, z: number];
    /** Explicit camera look at point */
    cameraLookAt?: [x: number, y: number, z: number];
    /** How much the structure is magnified inside the frame */
    zoom: number;
    /** Fraction of empty space around the structure */
    margin: number;

    /** Partial override of the viewer state (light, background, ...) */
    viewer: CliViewerOptions;

    /** Base project file used (empty for the built-in batch project) */
    projectFile: string;

    /** Movie rendering options. Undefined when a still image is requested */
    movie?: CliMovieOptions;
}

/**
 * Options of the rotating-structure movie.
 * @remarks Defined when the output file has a movie extension
 */
export interface CliMovieOptions {

    /** Output extension: .webm, .mp4 or .mkv */
    extension: string;
    /** Number of frames */
    frames: number;
    /** Frames per second */
    fps: number;
    /** Total rotation angle in degrees */
    rotation: number;
    /** Axis the camera turns around: x, y, z, a, b, c or up */
    axis: string;
    /** Rotate forth and back to obtain a seamless loop */
    pingpong: boolean;
}

/**
 * Options that override the viewer state (`Viewer3DState`)
 * coming from the project. Only the given fields are changed.
 */
export interface CliViewerOptions {

    /** Scene background colour (ignored when rendering transparent) */
    background?: string;
    /** Enable depth cueing (fog) */
    depthCueing?: boolean;
    /** Depth cueing start distance */
    depthNear?: number;
    /** Depth cueing end distance */
    depthFar?: number;
    /** Ambient light colour */
    ambientColor?: string;
    /** Ambient light intensity */
    ambientIntensity?: number;
    /** Intensity applied to all the directional lights */
    directionalIntensity?: number;
}

/** Answer of the main process to the image save request */
export interface CliSaveResult {

    /** Empty string on success, otherwise the error message */
    error?: string;

    /** Path of the written file */
    payload?: string;
}