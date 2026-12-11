<script setup lang="ts">
/**
 * @component
 * Controls for the X-Ray diffraction pattern computation.
 *
 * @author Mario Valle "mvalle at ikmail.com"
 * @since 2024-11-04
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
import {ref, reactive, watchEffect} from "vue";
import {showSystemAlert} from "@/services/AlertMessage";
import {askNode, receiveFromNode, sendToNode} from "@/services/RoutesClient";
import type {CtrlParams} from "@/types";

import DebouncedRangeSlider from "@/widgets/DebouncedRangeSlider.vue";
import DebouncedSlider from "@/widgets/DebouncedSlider.vue";
import ThrottledButton from "@/widgets/ThrottledButton.vue";
import TitledSlot from "@/widgets/TitledSlot.vue";

/** List of codes for the v-select widget */
interface WavelengthCodes {
    /** Label that appears on the selector */
    title?: string;
    /** Type of the special entries */
    type?: string;
    /** Value returned by the selector */
    value?: string;
}

const wavelengthCodes = reactive<WavelengthCodes[]>([]);
const enableComputation = ref(false);
const neutronCodes = reactive<WavelengthCodes[]>([]);

const showXRayWavelength = ref(1.54184);
const showNeutronWavelength = ref(0.15400);

// > Persistent state that is saved in the project file
// Except thetaLow and thetaHigh that are combined in the theta variable
const state = reactive({
    width: 0.1,
    threshold: 3,
    xRayCode: "CuKa",
    manualXRayWavelength: 1.54184,
    method: "xrd",
    neutronCode: "Thermal",
    manualNeutronWavelength: 0.15400
});
const theta = ref([0, 90]);

// > Properties
const {id, label} = defineProps<{

    /** Its own module id */
    id: string;

    /** Label on the node selector */
    label: string;
}>();

// > Initialize the ui
askNode(id, "init")
    .then((params) => {
        enableComputation.value = params.enableComputation as boolean ?? false;
        theta.value[0] = params.thetaLow as number ?? 0;
        theta.value[1] = params.thetaHigh as number ?? 90;
        state.width = params.width as number ?? 0.1;
        const codes = params.wavelengthCodes as string[] ?? [];
        wavelengthCodes.length = 0;
        for(const code of codes) wavelengthCodes.push({title: code, value: code});
        wavelengthCodes.push({type:  "divider"}, {title: "Manual", value: "Manual"});
        state.xRayCode = params.wavelengthCode as string ?? "CuKa";
        state.manualXRayWavelength = params.wavelengthNumeric as number ?? 1.54184;
        state.threshold = params.threshold as number ?? 3;

        neutronCodes.length = 0;
        const ncodes = params.neutronCodes as string[] ?? [];
        for(const code of ncodes) neutronCodes.push({title: code, value: code});
        neutronCodes.push({type:  "divider"}, {title: "Manual", value: "Manual"});
        state.neutronCode = params.neutronCode as string ?? "Thermal";
        state.manualNeutronWavelength = params.neutronWavelength as number ?? 0.15400;
        state.method = params.method as string ?? "xrd";

        showXRayWavelength.value = params.xRayLambda as number ?? 1.54184;
        showNeutronWavelength.value = params.neutronLambda as number ?? 0.15400;
    })
    .catch((error: Error) => {
        showSystemAlert(`Error from UI init for ${label}: ${error.message}`);
    });

/** Changing computation parameters (automatically cleaned on unmount) */
watchEffect(() => {

    sendToNode(id, "compute", {
        wavelengthCode: state.xRayCode,
        wavelengthNumeric: state.manualXRayWavelength,
        thetaLow: theta.value[0],
        thetaHigh: theta.value[1],
        width: state.width,
        threshold: state.threshold,
        method: state.method,
        neutronCode: state.neutronCode,
        neutronWavelength: state.manualNeutronWavelength
    });
});

/** Receive if a structure has been loaded */
receiveFromNode(id, "enable", (params: CtrlParams) => {
    enableComputation.value = params.enableComputation as boolean ?? false;
});

const resetParameters = (): void => {

    state.width = 0.1;
    state.threshold = 3;
    theta.value[0] = 0;
    theta.value[1] = 90;
};

/**
 * Convert the wavelength code to numeric
 *
 * @param title - Wavelength code selected
 */
const updateWavelength = (title: string): void => {

    const method = state.method;
    if(title === "Manual") {
        if(method === "xrd") showXRayWavelength.value = state.manualXRayWavelength;
        else if(method === "nd") showNeutronWavelength.value = state.manualNeutronWavelength;
        return;
    }
    void askNode(id, "lambda", {code: title, method})
            .then((params) => {
                const lambda = params.lambda as number;
                if(lambda) {
                    if(method === "xrd") showXRayWavelength.value = lambda;
                    else if(method === "nd") showNeutronWavelength.value = lambda;
                }
            });
};

const updateManual = (): void => {

    const method = state.method;
    if(method === "xrd") {
        if(state.xRayCode !== "Manual") return;
        state.manualXRayWavelength = showXRayWavelength.value;
    }
    else if(method === "nd") {
        if(state.neutronCode !== "Manual") return;
        state.manualNeutronWavelength = showNeutronWavelength.value;
    }
};

</script>


<template>
<v-container class="container">

  <titled-slot title="Diffraction method:" inline class="mt-6">
    <v-btn-toggle v-model="state.method" mandatory class="ml-0">
      <v-btn value="xrd">X-Ray</v-btn>
      <v-btn value="nd">Neutron</v-btn>
    </v-btn-toggle>
  </titled-slot>

  <v-container v-if="state.method === 'xrd'" class="pa-0 mt-6">
    <v-select v-model="state.xRayCode" :items="wavelengthCodes"
              class="my-4" label="Wavelength"
              @update:model-value="updateWavelength" />
    <v-number-input v-model="showXRayWavelength" :hide-details="true"
                  :readonly="state.xRayCode !== 'Manual'"
                  label="Numeric wavelength" :precision="6" class="mb-4"
                  :min="0.1" :max="4" :step="0.1" @update:modelValue="updateManual" />
  </v-container>
  <v-container v-else-if="state.method === 'nd'" class="pa-0 mt-6">
    <v-select v-model="state.neutronCode" :items="neutronCodes"
              class="my-4" label="Neutrons"
              @update:model-value="updateWavelength"/>
    <v-number-input v-model="showNeutronWavelength" :hide-details="true"
                  :readonly="state.neutronCode !== 'Manual'"
                  label="Numeric wavelength" :precision="5" class="mb-4"
                  :min="0.001" :max="4" :step="0.00001" @update:modelValue="updateManual"/>
  </v-container>
  <debounced-range-slider v-slot="{values}" v-model="theta"
                          :step="0.01" :min="0" :max="90"
                          class="ml-2 pr-6">
    <v-label :text="`Two theta range (${values[0].toFixed(2)} – ${values[1].toFixed(2)})`"
             class="mt-2 no-select"/>
  </debounced-range-slider>
  <debounced-slider v-slot="{value}" v-model="state.width"
                    :min="0" :max="1" :step="0.05" class="ml-2 mb-2">
    <v-label :text="`Peak width (${value.toFixed(2)})`" class="no-select" />
  </debounced-slider>
  <debounced-slider v-slot="{value}" v-model="state.threshold"
                    :min="0.1" :max="10" :step="0.1" class="ml-2 mb-6">
    <v-label :text="`Peak threshold (${value.toFixed(0)}%)`" class="no-select" />
  </debounced-slider>
  <throttled-button label="Reset parameters"
                    @click="resetParameters" />
  <throttled-button label="Open chart"
                    :disabled="!enableComputation"
                    @click="sendToNode(id, 'open')" />
</v-container>
</template>
