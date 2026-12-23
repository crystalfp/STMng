/**
 * Specific types for the graph editor
 *
 * @packageDocumentation
 *
 * @author Mario Valle "mvalle at ikmail.com"
 * @since 2026-12-18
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
import type {GraphicType} from "./NodeInfo";

/**
 * Available node
 */
export interface AvailableNode {

    /** ID of the node */
    idPrefix: string;

    /** The label that appears on the node selector */
    label: string;

    /** True if the node accepts inputs */
    hasInput: boolean;

    /** True if the node send a structure down the pipeline */
    hasOutput: boolean;

    /** "out": generates graphical output, "in": the viewer, "none": is pure computation */
    graphic: GraphicType;

    /** The type of the node (valid values in electron/modules/ProjectManager.ts) */
    type: string;
}

export interface GraphPosition {
    /** X (pixels) */
    x: number;
    /** Y (pixels) */
    y: number;
}

/**
 * One node of the project
 */
export interface GraphNode {

	/** ID of the node */
	id: string;

    /** The label that appears on the node */
    label: string;

    /** True if the node accepts inputs */
    hasInput: boolean;

	/** True if the node send a structure down the pipeline */
	hasOutput: boolean;

	/** "out": generates graphical output, "in": the viewer, "none": is pure computation */
	graphic: GraphicType;

	/** The type of the node (valid values in electron/modules/ProjectManager.ts) */
	type: string;

    /** Node position on the graph */
    position: GraphPosition;

	/** Size of the node (computed on display) */
	size?: {
        /** Width */
        w: number;
        /** Height */
        h: number;
    };

    /** If the node has been selected */
    selected?: boolean;
}

/**
 * One edge of the graph
 */
export interface GraphEdge {

	/** ID of the starting node */
	fromId: string;

	/** ID of the ending node */
	toId: string;

    /** Parameters for the line edge */
    p?: number[];
}
