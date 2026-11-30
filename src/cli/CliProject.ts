/**
 * Build the project used by the batch (command line) mode.
 *
 * @remarks
 * The batch mode is a normal STMng project: the same nodes, the same
 * connections and the same state fields. Here only the graph is
 * chosen and the command line values are merged into the node states.
 * This keeps the command line code separate from the application code.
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
import {readFileSync, unlinkSync, writeFileSync} from "node:fs";
import path from "node:path";
import {tmpNameSync} from "tmp";
import type {CtrlParams, Project, ProjectGraph} from "@/types";
import {NODE_TYPES, type CliStatusValue} from "./CliOptions";

/**
 * The project used when no project file is given on the command line.
 * It contains only the nodes needed to render a structure.
 */
export const CLI_PROJECT: Project = {
    graph: {
        reader:    {label: "Reader",         type: NODE_TYPES.reader},
        symmetry:  {label: "Symmetries",     type: NODE_TYPES.symmetry,  in: "reader"},
        unit:      {label: "Unit Cell",      type: NODE_TYPES.unit,      in: "symmetry"},
        bonds:     {label: "Bonds",          type: NODE_TYPES.bonds,     in: "unit"},
        polyhedra: {label: "Polyhedra",      type: NODE_TYPES.polyhedra, in: "bonds"},
        slice:     {label: "Slicer",         type: NODE_TYPES.slice,     in: "polyhedra"},
        draw:      {label: "Draw structure", type: NODE_TYPES.draw,      in: "slice"},
        viewer:    {label: "Viewer",         type: NODE_TYPES.viewer}
    },
    ui: {}
};

/** Result of the project preparation */
export interface CliProjectResult {

    /** The project to be loaded */
    project: Project;

    /** The project serialized as it would be written in a .stm file */
    text: string;
}

/**
 * Read a project from file
 *
 * @param filename - Path of the project file
 * @returns The project
 * @throws Error.
 * If the file cannot be read or is not a project
 */
const readProject = (filename: string): Project => {

    let text: string;
    try {
        text = readFileSync(filename, "utf8");
    }
    catch(error) {
        throw Error(`cannot read project "${filename}": ${(error as Error).message}`);
    }

    let project: Project;
    try {
        project = JSON.parse(text) as Project;
    }
    catch(error) {
        throw Error(`project "${filename}" is not a valid JSON file: ${(error as Error).message}`);
    }
    if(!project?.graph || Object.keys(project.graph).length === 0) {
        throw Error(`project "${filename}" has no node graph`);
    }
    return project;
};

/**
 * Merge the command line node states in the project
 *
 * @param project - The project to be updated
 * @param statusByType - Node states keyed by node type
 * @returns The number of nodes changed
 */
const mergeStatus = (project: Project,
                     statusByType: Record<string, Record<string, CliStatusValue>>): number => {

    project.ui ??= {};

    let changed = 0;
    for(const [id, node] of Object.entries(project.graph)) {

        const status = statusByType[node.type];
        if(!status) continue;

        project.ui[id] = {...project.ui[id], ...status} as CtrlParams;
        ++changed;
    }
    return changed;
};

/**
 * Build the project to be loaded for the batch run
 *
 * @param baseProject - Project file given on the command line (empty for the built-in one)
 * @param statusByType - Node states keyed by node type
 * @returns The project and its serialization
 * @throws Error.
 * If the base project cannot be read
 */
export const buildCliProject = (baseProject: string,
                                statusByType: Record<string, Record<string, CliStatusValue>>): CliProjectResult => {

    const project = baseProject && baseProject !== "" ?
                        readProject(baseProject) :
                        structuredClone(CLI_PROJECT);

    mergeStatus(project, statusByType);

    return {
        project,
        text: `${JSON.stringify(project, undefined, 2)}\n`
    };
};

/**
 * Write the project to a temporary file
 *
 * @param result - The project to be written
 * @returns The path of the written file
 */
export const writeCliProject = (result: CliProjectResult, directory = ""): string => {

    // The project is written where the run can write: the private session
    // directory when it exists, the system temporary directory otherwise
    const filename = directory === "" ?
                         tmpNameSync({prefix: "stmng-cli-project-", postfix: ".stm"}) :
                         path.join(directory, `stmng-cli-project-${process.pid}.stm`);

    writeFileSync(filename, result.text, "utf8");
    return filename;
};

/**
 * Remove a temporary file ignoring errors
 *
 * @param filename - Path of the file to be removed
 */
export const removeCliProject = (filename: string): void => {

    try {
        unlinkSync(filename);
    }
    catch {
        // Nothing to do: the file is already gone
    }
};

/**
 * Serialize the graph of a project for logging
 *
 * @param graph - The project graph
 * @returns The node types in graph order
 */
export const graphDescription = (graph: ProjectGraph): string =>
    Object.entries(graph).map(([id, node]) => `${id}:${node.type}`).join(", ");