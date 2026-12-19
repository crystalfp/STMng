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
import type {AvailableNode, GraphNode, /* GraphEdge */} from "@/types/Graph";

const nodes = defineModel<GraphNode[]>("nodes", {required: true});
// const edges = defineModel<GraphEdge[]>("edges", {required: true});

const props = defineProps<{centering: boolean}>();

// >> Node dimensions
// const MIN_WIDTH = 80;
// const TEXT_MARGIN = 5;
// const START_TEXT_SECTION = 25;

// eslint-disable-next-line unicorn/no-null
let svg: SVGElement | null;

// > Mouse interaction
onMounted(() => {
    svg = document.querySelector<SVGElement>(".svg");
});
let startX = 0;
let startY = 0;
let dragging = false;
let vbX = 0;
let vbY = 0;

const SVG_WIDTH = 2500;
const SVG_HEIGHT = 3000;

const TOL = 5;
const bX = ref(0);
const bY = ref(0);
const bW = ref(SVG_WIDTH);
const bH = ref(SVG_HEIGHT);


const centerGraph = (resetScale=true): void => {

    let xMin = Number.POSITIVE_INFINITY;
    let yMin = Number.POSITIVE_INFINITY;
    const MARGIN = 10;

    for(const node of nodes.value) {

        if(node.position.x < xMin) xMin = node.position.x;
        if(node.position.y < yMin) yMin = node.position.y;
    }
    bX.value = xMin === Number.POSITIVE_INFINITY ? 0 : xMin-MARGIN;
    bY.value = yMin === Number.POSITIVE_INFINITY ? 0 : yMin-MARGIN;
    if(bX.value < 0) bX.value = 0;
    if(bY.value < 0) bY.value = 0;
    if(!resetScale) return;
    bW.value = SVG_WIDTH;
    bH.value = SVG_HEIGHT;
};

watch(props, () => centerGraph());

watchEffect(() => {

    for(const node of nodes.value) {
        // console.log("NODE:", node.id, node.label);
        node.size = {w: 8*(node.label.length+10), h: 50};
        node.selected = false;
    }

    setTimeout(() => {

        const t = document.querySelectorAll("text");
        let i = 0;
        for(const n of t) {
            const len = Math.ceil(n.getBoundingClientRect().width);
            nodes.value[i].size!.w = len+10;
            ++i;
        }
    }, 100);

    if(!dragging) centerGraph(false);
});

// watchEffect(() => {
//     for(const edge of edges.value) {
//         // console.log("EDGE:", edge.fromId, "->", edge.toId);
//     }
// });

const mousedown = (event: MouseEvent): void => {

    dragging = true;
    startX = event.clientX;
    startY = event.clientY;
    vbX = bX.value;
    vbY = bY.value;
};

const mouseup = (): void => {

    dragging = false;
};

const mousemove = (event: MouseEvent): void => {

    if(!dragging) return;
    const deltaX = event.clientX - startX;
    const deltaY = event.clientY - startY;
    if(Math.abs(deltaX) < TOL && Math.abs(deltaY) < TOL) return;

    // Convert screen pixels to SVG units (matters once you zoom)
    const scale = bW.value / svg!.clientWidth;
    bX.value = vbX - deltaX * scale;
    bY.value = vbY - deltaY * scale;
};

const ZOOM_STEP = 1.1;

const zoom = (event: WheelEvent): void => {

    if(event.deltaY > 0) {
        bW.value = Math.round(bW.value*ZOOM_STEP);
        bH.value = Math.round(bH.value*ZOOM_STEP);
    }
    else {
        bW.value = Math.round(bW.value/ZOOM_STEP);
        bH.value = Math.round(bH.value/ZOOM_STEP);
    }
};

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

const viewBox = computed(() => `${bX.value} ${bY.value} ${bW.value} ${bH.value}`);

const selectNode = (id: string): void => {

    for(const node of nodes.value) {
        if(node.id === id) {
            node.selected = !node.selected;
            break;
        }
    }
};

const selectPort = (id: string, isInput: boolean): void => {

    for(const node of nodes.value) {
        if(node.id === id) {
            console.log("Port", isInput ? "input" : "output", "on node", id);
            break;
        }
    }
};

</script>


<template>
<svg :width="SVG_WIDTH" :height="SVG_HEIGHT" x="0" y="0" :viewBox class="svg"
     xmlns="http://www.w3.org/2000/svg"
     @dragover.prevent="handleDragOver" @drop="handleDrop"
     @mousedown.prevent.stop="mousedown" @mouseup="mouseup" @mousemove.prevent.stop="mousemove" @wheel.prevent="zoom">
  <defs>
		<!-- Arrow -->
		<marker id="arrow" markerWidth="6" markerHeight="4" refX="4" refY="2"
		 		orient="auto" markerUnits="strokeWidth">
			<polygon points="0,0 0,4 6,2" fill="#FFF"/>
		</marker>
	</defs>
  <svg v-for="node of nodes" :id="node.id" :key="node.id" class="node"
       :x="node.position.x" :y="node.position.y"
       @mousedown.prevent.stop="selectNode(node.id)">
		<rect x="6" y="0" :fill="node.selected ? '#E6E600' : '#0F0'"
				:width="node.size!.w+10" :height="node.size!.h" rx="10" ry="10"/>
    <circle v-if="node.hasInput" cx="6" cy="25" r="5" class="port"
            @mousedown.stop="selectPort(node.id, true)"/>
    <circle v-if="node.hasOutput" :cx="node.size!.w+16" cy="25" r="5" class="port"
            @mousedown.stop="selectPort(node.id, false)"/>
    <text x="16" y="30" fill="#FFF" class="plain-text">{{ node.label }}</text>
  </svg>
</svg>
</template>


<style scoped>
.svg {
  font-family: Verdana, Arial, Helvetica, Geneva, "DejaVu Sans", sans-serif;
}

.plain-text {
  text-align: center;
  font-size: 1rem;
  font-family: Verdana, Arial, Helvetica, Geneva, "DejaVu Sans", sans-serif;
  color: #FFFFFF;
  text-shadow: 3px 3px 5px #000000;
  margin: 2px;
  overflow-wrap: break-word;
  word-break: normal;
  width: 100px;
}

.port {
  stroke: red;
  stroke-width: 2px;
  fill: blue;
  cursor: crosshair;
}
</style>
