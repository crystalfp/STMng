<script setup lang="ts">
/**
 * @component
 * Show the structure of the loaded project and makes possible to edit it.
 *
 * @author Mario Valle "mvalle at ikmail.com"
 * @since 2026-12-17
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
import {reactive, ref, computed, toRaw} from "vue";
import log from "electron-log";
import {GraphLayout} from "@/services/GraphLayout";
import {closeWindow, requestData, askNode, sendToNode} from "@/services/RoutesClient";
import {handleSpecialKeys} from "@/services/HandleSpecialKeys";
import {theme} from "@/services/ReceiveTheme";
import type {ProjectInfo, GraphicType} from "@/types/NodeInfo";
import type {CtrlParams, ProjectGraph} from "@/types";
import type {AvailableNode, GraphNode, GraphEdge} from "@/types/Graph";

import GraphEditor from "@/widgets/GraphEditor.vue";

const windowPath = "/project-editor";

/** List of all available nodes */
const availableNodes = reactive<AvailableNode[]>([]);

/** Data for the context menu showing the description and help of one available node */
const showContextMenu = ref(false);
const xMenu = ref(0);
const yMenu = ref(0);
const textMenu = ref("");
const titleMenu = ref("");
const keyMenu = ref("");

/** If the project has been modified */
const projectModified = ref(false);

/** Path to the current loaded project file or
 *  an empty string for the default project */
const currentProjectPath = ref("");

/** The graph nodes and edges */
const nodes = ref<GraphNode[]>([]);
const edges = ref<GraphEdge[]>([]);

// Spacing between nodes in the diagonal default layout
const X_INCREMENT = 150;
const Y_INCREMENT = 70;

const centering = ref(false);

/**
 * Format graph data for the editor
 *
 * @param projectInfo - Project data from the main process
 */
const prepareGraph = (projectInfo: ProjectInfo): void => {

    let x = 5;
    let y = 5;

    // Fill the nodes
    nodes.value.length = 0;
    for(const item in projectInfo.graph) {

        const node = projectInfo.graph[item];

        let hasOutput = false;
        let hasInput = false;
        let graphic: GraphicType = "none";
        for(const all of projectInfo.allNodes) {
            if(all.type === node.type) {
                hasInput = all.in;
                hasOutput = all.out;
                graphic = all.graphic;
                break;
            }
        }
        if(node.x !== undefined && node.y !== undefined) {
            x = node.x;
            y = node.y;
        }
        nodes.value.push({
            id: item,
            label: node.label,
            hasInput,
            hasOutput,
            graphic,
            type: node.type,
            position: {x, y}
        });

        x += X_INCREMENT;
        y += Y_INCREMENT;
    }

    // Fill the edges
    edges.value.length = 0;
    for(const item in projectInfo.graph) {

        const node = projectInfo.graph[item];

        const toId = node.id;
        const fromId = node.in;

        if(fromId) edges.value.push({
            fromId,
            toId
        });
    }

    resetView();
};

/**
 * Format available nodes list
 *
 * @param projectInfo - Project data from the main process
 */
 const prepareAvailableNodes = (projectInfo: ProjectInfo): void => {

    availableNodes.length = 0;
    for(const item of projectInfo.allNodes) {

        if(item.type === "viewer-3d") continue;

        const availableNode: AvailableNode = {

            idPrefix: item.idPrefix,
            label: item.type.at(0)!.toUpperCase() +
                   item.type.slice(1).replaceAll("-", " "),
            hasInput: item.in,
            hasOutput: item.out,
            graphic: item.graphic,
            type: item.type
        };

        availableNodes.push(availableNode);
    }

    const collator = new Intl.Collator();
    availableNodes.sort((a, b) => collator.compare(a.label, b.label));
};

/**
 * Create a new, empty project
 */
const createProjectGraph = (): void => {

    nodes.value.length = 0;
    nodes.value.push({
        id: "viewer",
        label: "Viewer",
        hasInput: false,
        hasOutput: false,
        graphic: "in",
        type: "viewer-3d",
        position: {x: 360, y: 300}
    });
    projectModified.value = true;
};

/**
 * Compare element in node list to produce the saved graph
 *
 * @param a - First element in the node list
 * @param b - Second element in the node list
 */
const sortGraph = (a: GraphNode, b: GraphNode): number => {

    const dx = a.position.x - b.position.x;
    return (dx < 10 && dx > -10) ?
                    // This is dy
                    a.position.y - b.position.y : dx;
};

// Keys that must never be used as object property names to avoid prototype pollution
const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Sanitize an identifier so it is safe to use as an object key.
 *
 * @param id - The identifier to sanitize
 * @returns Safe identifier, or undefined if the input is not usable.
 */
// eslint-disable-next-line unicorn/no-null
const sanitizeId = (id: string | undefined | null): string | undefined => {

    if(!id) return undefined;
    return (DANGEROUS_KEYS.has(id)) ?
        // Prefix dangerous keys to ensure they cannot collide with Object.prototype
        `id_${id}` : id;
};

/**
 * Save the modified project
 *
 * @param saveAs - True if the project filename should be asked
 */
const saveProjectGraph = (saveAs: boolean): void => {

    let hasErrors = false;
    for(const node of nodes.value) {

        if(!node.hasInput) continue;
        let notConnected = true;
        for(const edge of edges.value) {
            if(edge.toId === node.id) {
                notConnected = false;
            }
        }
        if(notConnected) {
            reportError(`Node "${node.label}" input is unconnected`);
            hasErrors = true;
        }
    }

    if(hasErrors || !projectModified.value) return;

    // Sort the node left to right and top to bottom
    const sortedNodes = nodes.value.toSorted(sortGraph);

    const graph: ProjectGraph = {};
    for(const node of sortedNodes) {

        const safeId = sanitizeId(node.id);
        if(!safeId) continue;

        graph[safeId] = {
            label: node.label,
            type: node.type,
            x: Math.round(node.position.x),
            y: Math.round(node.position.y)
        };

        const inputs = [];
        for(const edge of edges.value) {
            if(edge.toId === node.id) inputs.push(edge.fromId);
        }
        if(inputs.length > 0) graph[safeId].in = inputs.join(",");
    }

    askNode("SYSTEM", "modified-project", {
        projectModified: JSON.stringify(graph),
        projectPath: saveAs ? "" : currentProjectPath.value
    })
    .then((result) => {
        if(!result.saved) return;
        projectModified.value = false;
        showConfirmNew.value = false;
    })
    .catch((error: Error) => {
        reportError(`Error from project save. Error: ${error.message}`);
    });
};

/** Receive the data and build the graph data and available nodes list */
requestData(windowPath, (params: CtrlParams) => {

    if(!params.project) return;

    const info = JSON.parse(params.project as string) as ProjectInfo;

    currentProjectPath.value = info.projectPath;
    prepareGraph(info);
    prepareAvailableNodes(info);
});

/** Capture and handle special keys (Escape, F1, F12) */
handleSpecialKeys(windowPath);

/**
 * Show a popup with the node description
 *
 * @param event - Mouse event
 * @param entry - Node type string
 * @param label - Node human readable name
 */
const contextMenu = (event: MouseEvent, entry: string, label: string): void => {

    if(showContextMenu.value) {
        showContextMenu.value = false;
    }
    else {
        askNode("SYSTEM", "description", {key: entry})
        .then((result) => {
            showContextMenu.value = true;
            xMenu.value = event.clientX;
            yMenu.value = event.clientY;
            textMenu.value = result.description as string ?? "";
            titleMenu.value = label;
            keyMenu.value = entry;
        })
        .catch((error: Error) => {
            reportError(`Error asking for node description: ${error.message}`);
        });
    }
};

/**
 * Open the help file for the selected node
 */
const openHelp = (): void => {

    sendToNode("SYSTEM", "node-help", {key: keyMenu.value});
    askNode("SYSTEM", "node-help", {key: keyMenu.value})
        .then((result) => {
            if(result.error) throw Error(result.error as string);
        })
        .catch((error: Error) => {
            reportError(`Error requesting node long description: ${error.message}`);
        });
};

const showConfirmNew = ref(false);

// For node deletion
const showConfirm = ref(false);
const selectedLabel = ref("");

/**
 * Confirmed deletion of the selected node
 */
const confirmDeletion = (): void => {

    // Close the dialog
    showConfirm.value = false;
/*
    let found = false;
    const last = graphFlow.length-1;
    for(let idx = last; idx >= 0; --idx) {

        if(selectedIds.has(graphFlow[idx].id)) {
            graphFlow.splice(idx, 1);
            projectModified.value = true;
            showPanel.value = false;
            found = true;
        }
    }
    if(found) {
        for(const node of graphFlow) {
            if(selectedIds.has(node.in)) {
                node.in = "";
            }
        }
    }
    selectedIds.clear();
    */
};

/**
 * Confirm the creation of a new project
 */
const confirmNewProject = (): void => {

    if(projectModified.value) showConfirmNew.value = true;
    else createProjectGraph();
};

/**
 * Reset the popup when clicking outside a node string
 */
const resetContextMenu = (): void => {
    showContextMenu.value = false;
};

/**
 * Exit from the exit confirmation dialog without saving modifications
 */
const exitWithoutSave = (): void => {

    window.removeEventListener("beforeunload", beforeClose);
    closeWindow(windowPath);
};

/**
 * Exit from the exit confirmation dialog saving modifications
 */
const exitAndSave = (): void => {

    showConfirmExit.value = false;
    window.removeEventListener("beforeunload", beforeClose);
    saveProjectGraph(true);
    closeWindow(windowPath);
};

/**
 * Exit request with check if modifications saved
 */
const tryToExit = (): void => {

    if(projectModified.value) {
        showConfirmExit.value = true;
    }
    else {
        window.removeEventListener("beforeunload", beforeClose);
        closeWindow(windowPath);
    }
};

// > Exit guards
const showConfirmExit = ref(false);
/**
 * Exit check before unload handler
 *
 * @param event - The before unload event
 */
const beforeClose = (event: BeforeUnloadEvent): void => {

    if(!projectModified.value) return;
    showConfirmExit.value = true;
    event.preventDefault();
};

/** To show error messages */
const notificationQueue = ref<string[]>([]);

/**
 * Report an error on screen and on the log file
 *
 * @param message - Error message
 */
const reportError = (message: string): void => {

    notificationQueue.value.push(message);
    log.error(message);
};

// > Drag and drop
/**
 * Start dragging from the available nodes list
 *
 * @param event - Drag event
 * @param nodeModel - Node from the available nodes list
 */
const handleDragStart = (event: DragEvent, nodeModel: AvailableNode): void => {

    if(!event.dataTransfer) return;
    const node = structuredClone(toRaw(nodeModel));
    const idPrefix = sanitizeId(node.idPrefix);
    if(!idPrefix) return;
    node.idPrefix = idPrefix;
    event.dataTransfer.setData("node", JSON.stringify(node));
    event.dataTransfer.effectAllowed = "move";
};

// Workaround to non-working CSS light-dark() in production
// const bck = computed(() => (theme.value === "light" ? "#AAAAAAC0" : "#2D3748C0"));
const border = computed(() => (theme.value === "light" ? "#808080" : "#B3B3B3"));

const resetView = (): void => {

    centering.value = !centering.value;
};

const gl = new GraphLayout();

const doLayout = ref(true);
const reLayout = (): void => {

    if(doLayout.value) {

        gl.saveCurrentLayout(nodes);
        gl.dagreLayout(nodes, edges);
        doLayout.value = false;
    }
    else {
        gl.applySavedLayout(nodes);
        doLayout.value = true;
    }
    projectModified.value = true;
};

</script>


<template>
<v-app :theme>
  <div class="program-editor-container" @contextmenu="resetContextMenu" @click="resetContextMenu">
    <div class="tr"><v-label class="column-title">Available nodes</v-label></div>
    <div class="cr">
      <div v-for="item in availableNodes" :key="item.type" class="list-item"
           :draggable="true" @dragstart="handleDragStart($event, item)"
           @contextmenu="contextMenu($event, item.type, item.label)">
        {{ item.label }}
      </div>
      <v-menu :modelValue="showContextMenu" :target="[xMenu, yMenu]" width="350">
        <v-card :title="titleMenu">
          <v-card-text>{{ textMenu }}</v-card-text>
          <v-card-actions>
            <v-btn @click="openHelp">Long description</v-btn>
          </v-card-actions>
        </v-card>
      </v-menu>
    </div>
    <div class="vv">
       <graph-editor v-model:nodes="nodes" v-model:edges="edges" :reset-view="centering"
                     :theme @change="projectModified = true"/>
    </div>
    <div class="bb button-strip">
      <v-btn @click="reLayout">{{ doLayout ? "Layout" : "Undo layout" }}</v-btn>
      <v-btn class="mr-4" @click="resetView">Reset view</v-btn>
      <v-btn @click="confirmNewProject">New project</v-btn>
      <v-btn :disabled="!projectModified || currentProjectPath===''"
            @click="saveProjectGraph(false)">Save</v-btn>
      <v-btn class="mr-4" :disabled="!projectModified" @click="saveProjectGraph(true)">Save as…</v-btn>
      <v-btn v-focus class="mr-2" @click="tryToExit">Close</v-btn>
    </div>
  </div>

  <v-dialog v-model="showConfirm">
  <v-card title="Confirm deletion" :text='`Do you want to remove the ${selectedLabel}?`'
          class="mx-auto no-select focus-visible-buttons" elevation="16" max-width="500">
    <v-card-actions>
        <v-btn v-focus @click="showConfirm=false">Dismiss</v-btn>
        <v-btn @click="confirmDeletion">Delete selection</v-btn>
    </v-card-actions>
  </v-card>
</v-dialog>

<v-dialog v-model="showConfirmExit">
  <v-card title="Confirm editor close" text="Project modified. Do you want to save it?"
          class="mx-auto no-select focus-visible-buttons" elevation="16" max-width="500">
    <v-card-actions>
        <v-btn v-focus @click="showConfirmExit=false">Dismiss</v-btn>
        <v-btn @click="exitWithoutSave">Discard</v-btn>
        <v-btn @click="exitAndSave">Save</v-btn>
    </v-card-actions>
  </v-card>
</v-dialog>

<v-dialog v-model="showConfirmNew">
  <v-card title="Discard editor content?" text="Project modified. Do you want to save it?"
          class="mx-auto no-select focus-visible-buttons" elevation="16" max-width="500">
    <v-card-actions>
        <v-btn v-focus @click="showConfirmNew=false">Dismiss</v-btn>
        <v-btn @click="showConfirmNew=false;createProjectGraph()">Discard</v-btn>
        <v-btn @click="saveProjectGraph">Save</v-btn>
    </v-card-actions>
  </v-card>
</v-dialog>

<v-snackbar-queue v-model="notificationQueue" min-height="68" timeout="6000"
                  display-strategy="overflow" :total-visible="5"
                  timer="bottom" max-width="250"
                  close-on-content-click color="red-darken-4" />
</v-app>
</template>


<style scoped>
.program-editor-container {
  display: grid;
  gap: 0 10px;
  grid-auto-flow: row;
  grid-template:
    "tr vv" 3rem
    "cr vv" 1fr
    "bb bb" auto / 250px 1fr;
  width: 100vw;
  height: 100vh;
  padding: 10px 10px 10px 15px;
}

.tr {
  grid-area: tr;
  margin-left: 10px;
}

.cr {
  grid-area: cr;
  margin-right: 0;
  margin-left: 10px;
  overflow-y: auto;
}

.bb {
  grid-area: bb;
  padding: 10px 20px 0 0;
}

.vv {
  grid-area: vv;
  margin-right: 30px;
  overflow: hidden;
  border: 1px solid v-bind(border);
}

.list-item {
  border: 1px solid transparent;
  user-select: none;
  cursor: move;
}

.info-line {
  width: 30%;
  height: 43px;
}

.mark {
  background-color: #DDDD00 !important;
}

.v-card-item__content {
  text-align: center;
}
</style>
