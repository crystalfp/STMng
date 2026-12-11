<script setup lang="ts">
/**
 * @component
 * Show the X-Ray diffraction chart in a secondary window.
 *
 * @author Mario Valle "mvalle at ikmail.com"
 * @since 2024-09-05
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
import {computed, ref} from "vue";
import {VisXYContainer, VisLine, VisAxis, VisScatter} from "@unovis/vue";
import {closeWindow, requestData, sendToNode} from "@/services/RoutesClient";
import {handleSpecialKeys} from "@/services/HandleSpecialKeys";
import {theme} from "@/services/ReceiveTheme";
import type {CtrlParams} from "@/types";

const windowPath = "/chart";

/**
 * Chart data
 * @notExported
 */
interface DataRecord {
    /** X value */
    x: number;
    /** Y value */
    y: number;
    /** Optional label */
    label?: string;
}

const points = ref<DataRecord[]>([]);
const scatter = ref<DataRecord[]>([]);
const peaks = ref<DataRecord[]>([]);
const forceUpdate = ref(true);
const peakLabels = ref<"none" | "hkl" | "peaks">("none");
const lineSmooth = ref(true);
const range = ref([0, 90]);
const showGrid = ref(true);

// Accessors for the charts
const xp = (d: DataRecord): number => d.x;
const yp = (d: DataRecord): number => d.y;
const lp = (d: DataRecord): string => d.label!;

/** Receive the chart data from the main window */
requestData(windowPath, (params: CtrlParams) => {

    const labelX = params.labelX as number[] ?? [];
    const labelY = params.labelY as number[] ?? [];
    const labelText = params.labelText as string[] ?? [];
    const lineX = params.lineX as number[] ?? [];
    const lineY = params.lineY as number[] ?? [];
    lineSmooth.value = params.lineSmooth as boolean ?? true;
    const rangeRaw = params.range as number[] ?? [0, 90];
    range.value[0] = rangeRaw[0];
    range.value[1] = rangeRaw[1];
    // const width = params.width as number ?? 0.1;
    // const mult = width > 0 ? 0.9394372786996513/width : 1;

    points.value.length = 0;
    let len = lineX.length;
    for(let i=0; i < len; ++i) {
        points.value.push({x: lineX[i], y: lineY[i]});
    }
    scatter.value.length = 0;
    peaks.value.length = 0;
    len = labelX.length;
    for(let i=0; i < len; ++i) {

		// const pos = labelText[i].indexOf("\n");
		// const label = labelText[i].slice(0, pos);
        scatter.value.push({
            x: labelX[i],
            y: labelY[i], // /mult,
            label: labelText[i]
        });
        peaks.value.push({
            x: labelX[i],
            y: labelY[i], // /mult,
            label: `[${labelX[i].toFixed(2)}, ${labelY[i].toFixed(2)}]`
        });
    }

    forceUpdate.value = !forceUpdate.value;
});

/** Capture and handle special keys (Escape, F1, F12) */
handleSpecialKeys(windowPath);

/**
 * Make a chart snapshot
 */
const makeImage = (): void => {

    sendToNode("SYSTEM", "save-snapshot", {
        routerPath: windowPath,
        title: "Save X-Ray diffraction chart snapshot",
        margin: 60
    });
};

/**
 * Save the chart point to a file
 */
const savePoints = (): void => {

    sendToNode("SYSTEM", "save-xrd");
};

/**
 * Save the spectra peaks to a file
 */
const savePeaks = (): void => {

    sendToNode("SYSTEM", "save-peaks");
};

const curveType = computed(() => (lineSmooth.value ? "basis" : "step"));

// Below there are settings (like labelColor) that seems redundant,
// but they make the screenshot works
</script>


<template>
<v-app :theme class="layout-app">
  <VisXYContainer :margin="{right: 20, top: 30, left: 20, bottom: 10}"
                  :bleed="{right: 0}"
                  :xDomain="range" :yDomain="[0, 100]" :duration="0"
                  :scaleByDomain="true" class="layout-main chart-container">
    <VisLine :key="forceUpdate" :data="points" :x="xp" :y="yp" :curveType/>
    <VisScatter v-if="peakLabels==='hkl'" :data="scatter" :x="xp" :y="yp"
                color="red" :size="4"
                :label="lp" labelColor="red" labelPosition="right" />
    <VisScatter v-else-if="peakLabels==='peaks'" :data="peaks" :x="xp" :y="yp"
                color="red" :size="4"
                :label="lp" labelColor="red" labelPosition="right" />
    <VisAxis type="x" label="2θ (degrees)" :gridLine="showGrid"
              labelColor="#6C778C" :labelFontSize="24" numTicks="10"
              tickTextColor="#6C778C"/>
    <VisAxis type="y" label="Intensity (a. u.)" :gridLine="showGrid"
              labelColor="#6C778C" :labelFontSize="24"
              tickTextColor="#6C778C"/>
  </VisXYContainer>
  <v-container class="layout-buttons">
    <v-btn-toggle v-model="peakLabels" mandatory class="mr-2">
      <v-btn value="none">None</v-btn>
      <v-btn value="hkl">Show HKL</v-btn>
      <v-btn value="peaks">Show Peaks</v-btn>
    </v-btn-toggle>
    <v-switch v-model="showGrid" label="Show grid"/>
    <v-btn class="ml-1" @click="savePeaks">Save peaks</v-btn>
    <v-btn @click="savePoints">Save points</v-btn>
    <v-btn @click="makeImage">Save image</v-btn>
    <v-btn v-focus @click="closeWindow(windowPath)">Close</v-btn>
  </v-container>
</v-app>
</template>


<style scoped>
.chart-container {
  --vis-axis-tick-color: #6C778C;
  --vis-axis-grid-color: #6C778C;
  --vis-axis-grid-line-dasharray: 1 3;
  --vis-axis-domain-line-dasharray: "none";
}

</style>
