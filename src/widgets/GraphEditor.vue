<script setup lang="ts">
/**
 * @component
 * Project graph editor widget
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
import {computed, onMounted, ref, watch, watchEffect} from "vue";
import type {AvailableNode, GraphNode, GraphEdge, GraphPosition} from "@/types/Graph";

// > Viewport
const SVG_WIDTH = 5000;
const SVG_HEIGHT = 6000;

const bX = ref(0);
const bY = ref(0);
const bW = ref(SVG_WIDTH);
const bH = ref(SVG_HEIGHT);

const viewBox = computed(() => `${bX.value} ${bY.value} ${bW.value} ${bH.value}`);

// > Global variables
// Move operations
let vbX = 0;
let vbY = 0;

const ZOOM_STEP = 1.1;
const PAN_STEP = 100;

const showPanel = ref(false);
const xPanel = ref(0);
const yPanel = ref(0);

let nodeSelected: GraphNode | undefined;
let nodeMoveScale = 1;
let nodeIn = "";

let edgeIn: number;
const edgeOut: number[] = [];

/**
 * Kind of mouse operation
 */
const MouseOperation = {
    idle:       0,
    background: 1,
    node:       2,
    port:       3,
} as const;
type Operation = (typeof MouseOperation)[keyof typeof MouseOperation];

const currentOperation = ref<Operation>(MouseOperation.idle);

// Mouse interaction
const TOL = 5;
const startX = ref(0);
const startY = ref(0);
const endX = ref(0);
const endY = ref(0);

// The SVG object
// eslint-disable-next-line unicorn/no-null
let svg: SVGElement | null;
onMounted(() => {
    svg = document.querySelector<SVGElement>(".svg");
});

const dontDelete = ref(false);
const showConfirm = ref(false);

// Specific node measures
const MARGIN_LEFT = 6;
const PADDING_RIGHT = 26;
const NODE_HEIGHT = 50;
const HALF_HEIGHT = NODE_HEIGHT/2;
const TEXT_BASE = HALF_HEIGHT+5;
const TEXT_PADDING = 10;
const GRAPH_MARGIN = 10;

// > Get input properties and define change emit
const nodes = defineModel<GraphNode[]>("nodes", {required: true});
const edges = defineModel<GraphEdge[]>("edges", {required: true});
const props = defineProps<{resetView: boolean; theme: string}>();
const emit = defineEmits<{change: []}>();

/**
 * Reset view position and zoom
 */
const resetGraphView = (): void => {

    let xMin = Number.POSITIVE_INFINITY;
    let yMin = Number.POSITIVE_INFINITY;

    for(const node of nodes.value) {

        if(node.position.x < xMin) xMin = node.position.x;
        if(node.position.y < yMin) yMin = node.position.y;
    }
    bX.value = xMin === Number.POSITIVE_INFINITY ? 0 : xMin-GRAPH_MARGIN;
    bY.value = yMin === Number.POSITIVE_INFINITY ? 0 : yMin-GRAPH_MARGIN;
    if(bX.value < 0) bX.value = 0;
    if(bY.value < 0) bY.value = 0;
    bW.value = SVG_WIDTH;
    bH.value = SVG_HEIGHT;
};
watch(() => props.resetView, () => resetGraphView());

// Change edges color when changing theme
const edgesColor = computed(() => (props.theme === "light" ? "#6A6A6A" : "#C4C4C4"));
const portColor = computed(() => (props.theme === "light" ? "#FFF" : "#000"));

/**
 * Compute horizontal delta between two ports
 *
 * @param xf - X of starting node
 * @param xt - X of ending node
 */
const xDelta = (xf: number, xt: number): number => (xt < xf+50 ? 200 : (xt-xf)/2);

/**
 * Compute the Bezier spline connection parameters
 *
 * @param portFrom - Position of the node from which the edge starts
 * @param portTo - Position of the node to which the edge connects
 */
const computeEdgeEndpoints = (portFrom: GraphPosition, portTo: GraphPosition): number[] => {

    const xf = portFrom.x;
    const yf = portFrom.y;
    const xt = portTo.x;
    const yt = portTo.y;
    const delta = xDelta(xf, xt);

    return [
        xf,
        yf,
        xt,
        yt,
        xf + delta,
        yf,
        xt - delta,
        yt
    ];
};

/**
 * Move the edge starting point
 *
 * @param edge - Edge to modify
 * @param xf - Edge starting point X coordinate
 * @param yf - Edge starting point Y coordinate
 */
const modifyFromEndpoint = (edge: GraphEdge, xf: number, yf: number): void => {

    if(!edge.p) return;
    edge.p[0] = xf;
    edge.p[1] = yf;
    const delta = xDelta(xf, edge.p[2]);
    edge.p[4] = xf + delta;
    edge.p[5] = yf;
    edge.p[6] = edge.p[2] - delta;
};

/**
 * Move the edge ending point
 *
 * @param edge - Edge to modify
 * @param xf - Edge ending point X coordinate
 * @param yf - Edge ending point Y coordinate
 */
const modifyToEndpoint = (edge: GraphEdge, xt: number, yt: number): void => {

    if(!edge.p) return;
    edge.p[2] = xt;
    edge.p[3] = yt;
    const delta = xDelta(edge.p[0], xt);
    edge.p[4] = edge.p[0] + delta;
    edge.p[6] = xt - delta;
    edge.p[7] = yt;
};

// React to input data change
watchEffect(() => {

    const nodeMap = new Map<string, number>();

    let i = 0;
    for(const node of nodes.value) {
        node.size = {w: 8*(node.label.length+TEXT_PADDING), h: NODE_HEIGHT};
        node.selected = false;
        nodeMap.set(node.id, i);
        ++i;
    }

    for(const edge of edges.value) {
        const nodeFrom = nodeMap.get(edge.fromId);
        if(nodeFrom === undefined) continue;
        const nodeTo = nodeMap.get(edge.toId);
        if(nodeTo === undefined) continue;
        edge.p = computeEdgeEndpoints(
                            {x: nodes.value[nodeFrom].position.x+nodes.value[nodeFrom].size!.w+PADDING_RIGHT,
                            y: nodes.value[nodeFrom].position.y+HALF_HEIGHT},
                            {x: nodes.value[nodeTo].position.x+MARGIN_LEFT,
                            y: nodes.value[nodeTo].position.y+HALF_HEIGHT});
    }

    setTimeout(() => {

        const t = svg!.querySelectorAll("text.plain-text");
        i = 0;
        for(const n of t) {
            const len = Math.ceil(n.getBoundingClientRect().width);
            nodes.value[i].size!.w = len+TEXT_PADDING;
            ++i;
        }

        for(const edge of edges.value) {

            const nodeFrom = nodeMap.get(edge.fromId);
            if(nodeFrom === undefined) continue;
            const nodeTo = nodeMap.get(edge.toId);
            if(nodeTo === undefined) continue;
            edge.p = computeEdgeEndpoints(
                               {x: nodes.value[nodeFrom].position.x+
                                   nodes.value[nodeFrom].size!.w+PADDING_RIGHT,
                                y: nodes.value[nodeFrom].position.y+HALF_HEIGHT},
                               {x: nodes.value[nodeTo].position.x+MARGIN_LEFT,
                                y: nodes.value[nodeTo].position.y+HALF_HEIGHT});
        }
    }, 100);
});

// > Wheel
/**
 * Zoom using the wheel
 *
 * @param event - Wheel event
 */
const zoom = (event: WheelEvent): void => {

    if(event.ctrlKey) {
        if(event.deltaY > 0) {
            bW.value = Math.round(bW.value*ZOOM_STEP);
            bH.value = Math.round(bH.value*ZOOM_STEP);
        }
        else {
            bW.value = Math.round(bW.value/ZOOM_STEP);
            bH.value = Math.round(bH.value/ZOOM_STEP);
        }
    }
    else if(event.shiftKey) {
        const scale = bW.value / svg!.clientWidth;
        if(event.deltaY > 0) {
            bY.value = Math.round(bY.value - PAN_STEP * scale);
            if(bY.value < 0) bY.value = 0;
        }
        else {
            bY.value = Math.round(bY.value + PAN_STEP * scale);
        }
    }
    else {
        const scale = bW.value / svg!.clientWidth;
        if(event.deltaY > 0) {
            bX.value = Math.round(bX.value - PAN_STEP * scale);
            if(bX.value < 0) bX.value = 0;
        }
        else {
            bX.value = Math.round(bX.value + PAN_STEP * scale);
        }
    }
};

// > Drag and drop
/**
 * Enter the graph area with a node to add
 * @remarks preventDefault is on the v-on call
 *
 * @param event - Drag event
 */
const handleDragOver = (event: DragEvent): void => {

    if(event.dataTransfer) {
        event.dataTransfer.dropEffect = "move";
    }
};

/**
 * Drop a node into the graph
 *
 * @param event - Drag event
 */
const handleDrop = (event: DragEvent): void => {

    const droppedData = event.dataTransfer?.getData("node");
    if(!droppedData) return;
    const nodeModel = JSON.parse(droppedData) as AvailableNode;

    let seq = 0;
    let found = true;
    let id = nodeModel.idPrefix;
    while(found) {
        found = false;
        for(const entry of nodes.value) {
            if(entry.id === id) {
                found = true;
                ++seq;
                id = `${nodeModel.idPrefix}${seq}`;
                break;
            }
        }
    }

    const label = `${nodeModel.label} (${id})`;

    const position = {
        x: event.offsetX + bX.value,
        y: event.offsetY + bY.value
    };

    const node: GraphNode = {

        id,
        label,
        hasInput: nodeModel.hasInput,
        hasOutput: nodeModel.hasOutput,
        graphic: nodeModel.graphic,
        type: nodeModel.type,
        position
    };
    nodes.value.push(node);
};

// > Mouse operations

// >> On the background/global
/**
 * Start clicking on the background
 *
 * @param event - Mouse event
 */
const mousedown = (event: MouseEvent): void => {

    for(const node of nodes.value) node.selected = false;
    dontDelete.value = false;

    if(event.button !== 0) return;
    currentOperation.value = MouseOperation.background;
    startX.value = event.clientX;
    startY.value = event.clientY;
    vbX = bX.value;
    vbY = bY.value;
    showPanel.value = false;

    if(svg) svg.style.cursor = "grabbing";
};

/**
 * End mouse movement
 */
const mouseup = (): void => {

    currentOperation.value = MouseOperation.idle;
    if(svg) svg.style.cursor = "grab";
};

let previousX = 0;
let previousY = 0;

/**
 * Drag the mouse on the background
 *
 * @param event - Mouse event
 */
const mousemove = (event: MouseEvent): void => {

    const deltaX = event.clientX - startX.value;
    const deltaY = event.clientY - startY.value;

    // const deltaX = event.clientX - previousX;
    // const deltaY = event.clientY - previousY;
    // previousX = event.clientX;
    // previousY = event.clientY;

    if(Math.abs(deltaX) < TOL && Math.abs(deltaY) < TOL) return;

    switch(currentOperation.value) {

        case MouseOperation.idle:
            return;

        case MouseOperation.background: {
            // Convert screen pixels to SVG units (matters once you zoom)
            const scale = bW.value / svg!.clientWidth;
            bX.value = vbX - deltaX * scale;
            bY.value = vbY - deltaY * scale;

            if(bX.value < 0) bX.value = 0;
            if(bY.value < 0) bY.value = 0;

            break;
        }
        case MouseOperation.node: {

            if(!nodeSelected || event.button !== 0) return;

            startX.value = event.clientX;
            startY.value = event.clientY;

            nodeSelected.position.x += deltaX*nodeMoveScale;
            nodeSelected.position.y += deltaY*nodeMoveScale;

            if(nodeSelected.position.x < 0) nodeSelected.position.x = 0;
            if(nodeSelected.position.y < 0) nodeSelected.position.y = 0;

            // Move edge entering the node if present
            if(edgeIn >= 0) {
                const xf = nodeSelected.position.x+MARGIN_LEFT;
                const yf = nodeSelected.position.y+HALF_HEIGHT;
                modifyToEndpoint(edges.value[edgeIn], xf, yf);
            }

            // Move edges exiting the node if present
            if(edgeOut.length === 0) return;
            const xt = nodeSelected.position.x+nodeSelected.size!.w+PADDING_RIGHT;
            const yt = nodeSelected.position.y+HALF_HEIGHT;
            for(const idx of edgeOut) {

                modifyFromEndpoint(edges.value[idx], xt, yt);
            }
            break;
        }
        case MouseOperation.port: {

            const dX = event.clientX - previousX;
            const dY = event.clientY - previousY;
            previousX = event.clientX;
            previousY = event.clientY;
            endX.value += dX*nodeMoveScale;
            endY.value += dY*nodeMoveScale;
            break;
        }
    }
};

// >> Operations on a node
/**
 * Select a node by clicking
 *
 * @param event - Mouse event
 * @param id - Id of the selected node
 */
const selectNode = (event: MouseEvent, id: string): void => {

    const button = event.button;
    if(button !== 0 && button !== 2) return;

    nodeIn = "";
    let idx = 0;
    edgeOut.length = 0;
    edgeIn = -1;
    for(const edge of edges.value) {
        if(edge.toId === id) {
            nodeIn = edge.fromId;
            edgeIn = idx;
        }
        else if(edge.fromId === id) {
            edgeOut.push(idx);
        }
        ++idx;
    }

    for(const node of nodes.value) {

        if(node.id === id) {
            if(button === 0) {
                node.selected = !node.selected;
            }
            else if(button === 2) node.selected = true;
            nodeSelected = node;
            dontDelete.value = node.type === "viewer-3d";
        }
        else if(node.id === nodeIn) {
            nodeIn = node.label;
            node.selected = false;
        }
        else {
            node.selected = false;
        }
    }

    startX.value = event.clientX;
    startY.value = event.clientY;
    currentOperation.value = MouseOperation.node;
    nodeMoveScale = bW.value / svg!.clientWidth;
};

/**
 * End dragging the node
 */
const releaseNode = (): void => {

    currentOperation.value = MouseOperation.idle;

    emit("change");
};

// >> Drawing/deleting the edges
let startId = "";
let startInPort = false;

/**
 * Click of a node port
 *
 * @param id - Id of the node
 * @param isInput - True if the port selected is a node input
 */
const selectPort = (event: MouseEvent, id: string, isInput: boolean): void => {

    nodeMoveScale = bW.value / svg!.clientWidth;
    currentOperation.value = MouseOperation.port;
    for(const node of nodes.value) {
        if(node.id === id) {

            startInPort = isInput;
            startId = id;

            startX.value = node.position.x+(isInput ? MARGIN_LEFT : node.size!.w+PADDING_RIGHT);
            startY.value = node.position.y+HALF_HEIGHT;
            previousX = event.clientX;
            previousY = event.clientY;
            endX.value = startX.value;
            endY.value = startY.value;
            break;
        }
    }
};

/**
 * Release on a node port
 *
 * @param id - Id of the node at the end of the connection
 * @param isInput - True if the port selected is a node input
 */
const releasePort = (id: string, isInput: boolean): void => {

    currentOperation.value = MouseOperation.idle;

    // Do not connect input to input or output to output
    // Do not connect output to input of the same node
    if(startInPort === isInput || startId === id) return;

    for(const node of nodes.value) {
        if(node.id === id) {

            endX.value = node.position.x+(isInput ? MARGIN_LEFT : node.size!.w+PADDING_RIGHT);
            endY.value = node.position.y+HALF_HEIGHT;

            let idx = 0;
            let edgeFound = -1;
            let portFull = false;
            for(const edge of edges.value) {
                // If the edge is already there
                if((edge.fromId === startId && edge.toId === id) ||
                   (edge.fromId === id && edge.toId === startId)) {
                    edgeFound = idx;
                }
                // Cannot connect more than one input
                else if((isInput && edge.toId === id) ||
                        (startInPort && edge.toId === startId)) {
                    portFull = true;
                }
                ++idx;
            }
            if(edgeFound >= 0) {
                edges.value.splice(edgeFound, 1);
            }
            else if(portFull) return;
            else {
                let fromId;
                let toId;
                let portFrom;
                let portTo;
                if(startInPort) {
                    fromId = id;
                    toId = startId;
                    portTo = {x: startX.value, y: startY.value};
                    portFrom = {x: endX.value, y: endY.value};
                }
                else {
                    fromId = startId;
                    toId = id;
                    portFrom = {x: startX.value, y: startY.value};
                    portTo = {x: endX.value, y: endY.value};
                }
                const p = computeEdgeEndpoints(portFrom, portTo);
                edges.value.push({fromId, toId, p});
            }

            emit("change");
            break;
        }
    }
};

/**
 * Show a popup with the node description
 *
 * @param event - Mouse event
 * @param node - Node
 */
const contextMenu = (event: MouseEvent, node: GraphNode): void => {

    if(event.button !== 2) return;
    const show = showPanel.value;
    showPanel.value = false;
    if(show) return;

    xPanel.value = event.clientX;
    yPanel.value = event.clientY;
    nodeSelected = node;

    showPanel.value = true;
    currentOperation.value = MouseOperation.idle;
};

/**
 * Create the SVG path (d=) of an edge
 *
 * @param p - List of parameters of the edge
 */
const edgePath = (p: number[]): string => {
    return `M ${p[0]} ${p[1]} C ${p[4]} ${p[5]} ${p[6]} ${p[7]} ${p[2]} ${p[3]}`;
};

/**
 * Ask to delete a node (then will ask confirmation)
 */
const askDeleteNode = (): void => {

    showPanel.value = false;
    showConfirm.value = true;
};

/**
 * Delete the node from the popup
 *
 * @param id - Id of the node to be deleted
 */
const confirmDeletion = (id: string | undefined): void => {

    if(!id) return;

    let idx = 0;
    for(const node of nodes.value) {

        if(node.id === id) {
            node.selected = !node.selected;
            nodeSelected = undefined;
            break;
        }

        ++idx;
    }
    nodes.value.splice(idx, 1);

    const edgesToDelete: number[] = [];

    idx = 0;
    for(const edge of edges.value) {
        if(edge.fromId === id || edge.toId === id) edgesToDelete.push(idx);
        ++idx;
    }

    for(let i=edgesToDelete.length-1; i >= 0; --i) {
        edges.value.splice(edgesToDelete[i], 1);
    }

    showConfirm.value = false;
};

/**
 * Update node label on the graph
 *
 * @param label - Edited label
 */
const updateLabel = (label: string): void => {

    if(!label || !nodeSelected) return;

    for(const node of nodes.value) {
        if(node.id === nodeSelected.id) {
            node.label = label;
            emit("change");
            break;
        }
    }
};

</script>


<template>
<svg :width="SVG_WIDTH" :height="SVG_HEIGHT" x="0" y="0" :viewBox
     xmlns="http://www.w3.org/2000/svg" class="svg"
     @dragover.prevent="handleDragOver" @drop="handleDrop"
     @mousedown.prevent.stop="mousedown" @mouseup="mouseup"
     @mousemove.prevent.stop="mousemove" @wheel.prevent="zoom">
  <defs>
		<marker id="arrow" markerWidth="8" markerHeight="6" refX="7" refY="3"
		 		    orient="auto" markerUnits="strokeWidth">
			<polygon points="0,0 0,6 8,3" :fill="edgesColor"/>
		</marker>
	</defs>
  <svg v-for="node of nodes" :id="node.id" :key="node.id" class="node"
       :x="node.position.x" :y="node.position.y">
	  <rect :x="MARGIN_LEFT" y="0" :fill="node.selected ? '#E6E600' : '#00FF40'"
		  :width="node.size!.w+2*TEXT_PADDING" :height="node.size!.h"
          rx="5" ry="5" class="node"
          @contextmenu="contextMenu($event, node)"
          @mousedown.stop="selectNode($event, node.id)"
          @mouseup="releaseNode"/>
    <circle v-if="node.hasInput" :cx="MARGIN_LEFT" :cy="HALF_HEIGHT"
            r="5" class="port" :fill="portColor"
            @mousedown.stop="selectPort($event, node.id, true)"
            @mouseup.stop="releasePort(node.id, true)"/>
    <circle v-if="node.hasOutput" :cx="node.size!.w+PADDING_RIGHT" :cy="HALF_HEIGHT"
            r="5" class="port" :fill="portColor"
            @mousedown.stop="selectPort($event, node.id, false)"
            @mouseup.stop="releasePort(node.id, true)"/>
    <text :x="MARGIN_LEFT+TEXT_PADDING" :y="TEXT_BASE" class="plain-text">{{ node.label }}</text>
  </svg>
  <svg v-for="edge of edges" :key="`${edge.fromId}${edge.toId}`" class="edge">
    <path :d="edgePath(edge.p!)" :stroke="edgesColor" class="path"
          marker-end="url(#arrow)" vector-effect="non-scaling-stroke"/>
	</svg>
  <svg v-if="currentOperation === MouseOperation.port">
    <line :x1="startX" :y1="startY" :x2="endX" :y2="endY" stroke="red" />
  </svg>
</svg>

<v-menu v-if="nodeSelected!==undefined" :modelValue="showPanel" :target="[xPanel, yPanel]" width="350" location="top"
        :close-on-content-click="false">
  <v-card :title="nodeSelected!.label" focus-visible-buttons class="panel">
    <v-card-text>
      <table style="width: 100%;">
        <tbody>
          <tr><td style="width: 6rem;">Node ID:</td><td>{{ nodeSelected!.id}}</td></tr>
          <tr><td>Node label:</td>
              <td><v-text-field v-model.trim="nodeSelected!.label" :hide-details="true"
                    density="compact" @update:modelValue="updateLabel"/></td></tr>
          <tr><td>Node type:</td><td>{{ nodeSelected!.type }}</td></tr>
          <tr v-if="nodeIn!==''"><td>Input from:</td><td>{{ nodeIn }}</td></tr>
          <tr><td>Graphics:</td><td>{{ nodeSelected!.graphic }}</td></tr>
        </tbody>
      </table>
    </v-card-text>
    <v-card-actions>
      <v-btn v-focus @click="showPanel=false">Close</v-btn>
      <v-btn :disabled="dontDelete" @click="askDeleteNode">Delete</v-btn>
    </v-card-actions>
  </v-card>
</v-menu>

<v-dialog v-model="showConfirm">
  <v-card title="Confirm deletion"
          :text='`Do you want to remove the "${nodeSelected?.label ?? "Unknown"}" node?`'
          class="mx-auto no-select focus-visible-buttons" elevation="16" max-width="500">
    <v-card-actions>
        <v-btn v-focus @click="showConfirm=false">Dismiss</v-btn>
        <v-btn @click="confirmDeletion(nodeSelected?.id)">Delete selected</v-btn>
    </v-card-actions>
  </v-card>
</v-dialog>

</template>


<style scoped>
.svg {
  font-family: Verdana, Arial, Helvetica, Geneva, "DejaVu Sans", sans-serif;
  cursor: grab;
}

.plain-text {
  font-size: 1.1rem;
  cursor: move;
  pointer-events: none;
  user-select: none;
}

.port {
  stroke: #00FF40;
  stroke-width: 2px;
  cursor: crosshair;
}

.panel {
  overflow: hidden auto;
}

.panel tr {
  line-height: 2rem;
}

.node {
  cursor: move;
}

.path {
  stroke-width: 2;
  stroke-linecap: butt;
  fill: none;
  stroke-opacity: 0.7;
  pointer-events: none;
}
</style>
