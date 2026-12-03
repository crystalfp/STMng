<script setup lang="ts">
/**
 * @component
 * Controls for the structure data reader.
 *
 * @author Mario Valle "mvalle at ikmail.com"
 * @since 2024-07-16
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
import {ref, reactive, watch, computed, onUnmounted} from "vue";
import {askNode, sendToNode, setFileInTitle} from "@/services/RoutesClient";
import {showNodeAlert, resetNodeAlert} from "@/services/AlertMessage";
import {useControlStore} from "@/stores/controlStore";
import {useConfigStore} from "@/stores/configStore";
import {resetCamera} from "@/services/ResetCamera";
import type {FileFilter} from "@/types";

import EnableCapture from "@/components/EnableCapture.vue";
import SelectFile from "@/widgets/SelectFile.vue";
import NodeAlert from "@/widgets/NodeAlert.vue";
import TitledSlot from "@/widgets/TitledSlot.vue";

/**
 * List of entries in the special collections
 * @notExported
 */
interface CollectionsEntryType {
    /** Title that appears in the widget (and the one searched over) */
    title: string;
    /** Corresponding index to load */
    idx: number;
}

// > Properties
const {id, label} = defineProps<{

    /** Its own module id */
    id: string;

    /** Label on the node selector */
    label: string;
}>();

/** Formats that could be loaded */
const fileFormats = [
    {title: "CHGCAR",           value: "CHGCAR"},
    {title: "CIF",              value: "CIF"},
    {title: "DL_POLY HISTORY",  value: "DL_POLY HISTORY"},
    {title: "Gaussian Cube",    value: "Gaussian Cube"},
    {title: "LAMMPS",           value: "LAMMPS"},
    {title: "LAMMPStrj",        value: "LAMMPStrj"},
    {title: "PDB",              value: "PDB"},
    {title: "POSCAR",           value: "POSCAR"},
    {title: "POSCAR + CP2K",    value: "POSCAR + CP2K"},
    {title: "POSCAR + ENERGY",  value: "POSCAR + ENERGY"},
    {title: "POSCAR + XDATCAR", value: "POSCAR + XDATCAR"},
    {title: "Quantum ESPRESSO", value: "Quantum ESPRESSO"},
    {title: "Shel-X",           value: "Shel-X"},
    {title: "XDATCAR5",         value: "XDATCAR5"},
    {title: "XYZ",              value: "XYZ"},
    {type:  "divider"},
    {type:  "subheader",        title: "Special sources"},
    {title: "Prototypes",       value: "Prototypes"},
    {title: "Collection",       value: "Collection"},
];

// > UI parameters
const countSteps      = ref(1);      // Total steps read
const step            = ref(1);      // Current step
const running         = ref(false);  // The steps are playing
const atomsTypes      = ref("");     // Atom types in the structure read
const loopSteps       = ref(false);  // If the sequence should loop
const stepBackward    = ref(false);  // Run steps backward
const format          = ref("");     // File format to be read
const inProgress      = ref(false);  // True during file load
const useBohr         = ref(true);   // Use Bohr units
const stepIncrement   = ref(1);      // How many steps skip every tick
const speed           = ref<0 | 1 | 2 | 3>(1); // Animation speed:
                                               // 0: no delay and disable rendering
                                               // 1: no delay
                                               // 2: delay 200ms
                                               // 3: delay 400ms
const readHydrogen    = ref(false);  // Read also hydrogen atoms for the PDB reader
const energyPerAtom   = ref(false);  // Energy file has energy per atom and not per structure
const appendFile      = ref(false);  // The file will be appended to the list of steps
const stepRange       = ref([1, 1]); // Range of steps
const showPrototypes  = ref(false);  // If the read comes from the prototypes database
const showCollection  = ref(false);  // If the read comes from the structure collection
const prototypesList  = reactive<CollectionsEntryType[]>([]); // The prototypes db content
const prototypeQuery  = ref();       // The selected prototype index
const mineral         = ref("");     // The selected prototype mineral tag
const pearson         = ref("");     // The selected prototype pearson tag
const strukturbericht = ref("");     // The selected prototype strukturbericht tag
const aflowTag        = ref("");     // The selected prototype aflow tag
const collectionList  = reactive<CollectionsEntryType[]>([]); // The structure collection content
const collectionQuery = ref();       // The selected collection entry index

// To clear the select atoms labels
const label1 = ref("");
const label2 = ref("");

const controlStore = useControlStore();

/**
 * Block rendering only while a trajectory is played at the highest speed.
 * @remarks The viewer renders an empty scene while this flag is set, so it
 * must never be set outside a running playback: a project saved with
 * speed 0 used to leave the viewer blank after every start.
 *
 * @param blocked - True to suspend the viewer rendering
 */
const setRenderingBlocked = (blocked: boolean): void => {
    controlStore.blockRendering = blocked;
};

/**
 * Keep the rendering flag in sync with the playback speed chosen by the user.
 * @remarks Rendering is suspended only while a playback runs at the fastest
 * speed. Outside a playback the scene must always be drawn, otherwise the
 * viewer stays empty (a project saved with speed 0 used to do exactly that).
 */
const checkRenderingSpeed = (): void => {
    setRenderingBlocked(running.value && speed.value === 0);
};
const configStore  = useConfigStore();

/**
 * Batch read structure file
 */
const batchRead = async (): Promise<void> => {

    // Get the special switches
    const params = await askNode("SYSTEM", "SWITCHES");
    if(!params.inputFile) return;

    // If there is an input file
    countSteps.value = 1;
    step.value = 1;
    inProgress.value = true;
    resetNodeAlert();

    const readParams = await askNode(id, "read", {
        format: format.value,
        fileToRead: params.inputFile,
        atomsTypes: atomsTypes.value,
        useBohr: useBohr.value,
    });

    if(readParams.error) throw Error(readParams.error as string);
    countSteps.value = readParams.countSteps as number ?? 1;
    inProgress.value = false;
    resetCamera();
    appendFile.value = false;
    stepRange.value[0] = 1;
    stepRange.value[1] = countSteps.value;

    // Set filename in title
    const file = (params.inputFile as string).replaceAll("\\", "/");
    const pos = file.lastIndexOf("/");
    setFileInTitle(file.slice(pos+1));

    // If there is an auxiliary file
    if(!params.auxFile) return;

    const auxParams = await askNode(id, "aux", {
        format: format.value,
        auxFileToRead: params.auxFile,
    });
    if(auxParams.error) throw Error(auxParams.error as string);
    countSteps.value = auxParams.countSteps as number ?? 1;
    stepRange.value[0] = 1;
    stepRange.value[1] = countSteps.value;
};

// Initialize the control
resetNodeAlert();
askNode(id, "init")
    .then(async (params) => {

        loopSteps.value     = params.loopSteps as boolean ?? false;
        stepBackward.value  = params.stepBackward as boolean ?? false;
        format.value        = params.format as string ?? "";
        atomsTypes.value    = params.atomsTypes as string ?? "";
        useBohr.value       = params.useBohr as boolean ?? true;
        readHydrogen.value  = params.readHydrogen as boolean ?? false;
        stepIncrement.value = params.stepIncrement as number ?? 1;
        speed.value         = params.speed as 0 | 1 | 2 | 3 ?? 2;
        energyPerAtom.value = params.energyPerAtom as boolean ?? false;
        const dbString      = params.db as string;
        prototypesList.length = 0;
        if(dbString) {
            const dbRaw = JSON.parse(dbString) as CollectionsEntryType[];
            for(const entry of dbRaw) prototypesList.push(entry);
        }
        collectionList.length = 0;
        const collectionString = params.collection as string;
        if(collectionString) {
            const collectionRaw = JSON.parse(collectionString) as CollectionsEntryType[];
            for(const entry of collectionRaw) collectionList.push(entry);
        }

        showCollection.value = format.value === "Collection";
        showPrototypes.value = format.value === "Prototypes";

        return batchRead();
    })
    .catch((error: Error) => {
        showNodeAlert(`Error in initialization for ${label}: ${error.message}`,
                      "structureReader");
    });

// Reset accumulate for fingerprint when changing to a single step structure
const stopWatcher1 = watch(countSteps, (after: number, before: number) => {

    if(after === 1 && before > 1) controlStore.fingerprintsAccumulate = false;
});

// Manage the step selection
const stopWatcher2 = watch(step, (
       after:  number,
       before: number) => {

    if(before === after || running.value) return;

    askNode(id, "step", {
            step: after,
        })
        .then((params) => {
            if(params.error) throw Error(params.error as string);
            if(configStore.camera.autoReset) resetCamera();
        })
        .catch((error: Error) => {
            showNodeAlert(`Error from stepping: ${error.message}`, "structureReader");
        });
});

// Manage the running step
const stopWatcher3 = watch(running, async () => {

    let isRunning = running.value;

    // Skip the drawing of the intermediate frames only while playing fast
    setRenderingBlocked(isRunning && speed.value === 0);

    while(isRunning) {

        let nextStep = step.value;

        if(stepBackward.value) {

            // Steps backward
            nextStep -= stepIncrement.value;

            if(nextStep === stepRange.value[0]) {

                if(loopSteps.value) nextStep = stepRange.value[1];
                else isRunning = false;
            }
            else if(nextStep < stepRange.value[0]) {
                if(loopSteps.value) nextStep = stepRange.value[1];
                else {
                    nextStep += stepIncrement.value;
                    isRunning = false;
                }
            }
        }
        else {

            // Steps forward
            nextStep += stepIncrement.value;

            if(nextStep === stepRange.value[1]) {

                if(loopSteps.value) nextStep = stepRange.value[0];
                else isRunning = false;
            }
            else if(nextStep > stepRange.value[1]) {

                if(loopSteps.value) nextStep = stepRange.value[0];
                else {
                    nextStep -= stepIncrement.value;
                    isRunning = false;
                }
            }
        }

        // Delay between steps
        if(speed.value === 2) await new Promise((resolve) => {setTimeout(resolve, 200);});
        else if(speed.value === 3) await new Promise((resolve) => {setTimeout(resolve, 400);});

        try {
            const response = await askNode(id, "step", {step: nextStep});
            if(response.error) throw Error(response.error as string);
            step.value = response.step as number;
            if(configStore.camera.autoReset) resetCamera();
            if(!running.value) break;
        }
        catch(error: unknown) {
            showNodeAlert(`Error from stepping: ${(error as Error).message}`, "structureReader");
        }
    }

    running.value = false;
    setRenderingBlocked(false);
});

const stopWatcher4 = watch([loopSteps, stepIncrement, stepBackward, speed], () => {

    sendToNode(id, "step-ctrl", {
        loopSteps: loopSteps.value,
        stepIncrement: stepIncrement.value,
        stepBackward: stepBackward.value,
        speed: speed.value
    });
});

/**
 * Change the current step by delta steps
 *
 * @param delta - How many steps the current one should move
 */
const deltaStep = (delta: number): void => {

    const changedStep = step.value + delta;
    if(changedStep < stepRange.value[0] || changedStep > stepRange.value[1]) return;
    step.value = changedStep;
};

/**
 * Start/stop automatic play of steps
 */
const togglePlay = (): void => {

    running.value = !running.value;
};

/**
 * Set the file format to load
 */
const setFormat = (): void => {

    sendToNode(id, "formats", {format: format.value});

    if(format.value === "Prototypes") {
        showPrototypes.value = true;
        showCollection.value = false;
        return;
    }
    if(format.value === "Collection") {
        showPrototypes.value = false;
        showCollection.value = true;
        return;
    }
    showPrototypes.value = false;
    showCollection.value = false;
    countSteps.value = 0;

    // Clean the labels of the file selectors
    label1.value = "";
    label2.value = "";

    // Reset blocked rendering
    if(speed.value !== 0) return;
    speed.value = 2;
    controlStore.blockRendering = false;
};

/** Formats that needs atoms types */
const formatsThatNeedsAtomTypes = new Set(["POSCAR",
                                           "CHGCAR",
                                           "LAMMPS",
                                           "LAMMPStrj",
                                           "POSCAR + XDATCAR",
                                           "POSCAR + CP2K",
                                           "POSCAR + ENERGY",
                                           "XDATCAR5"]);

/**
 * Check if the format needs the atom types
 *
 * @param fileFormat - The format to check
 * @returns The check result
 */
const needsAtomTypes = (fileFormat: string): boolean => formatsThatNeedsAtomTypes.has(fileFormat);

/**
 * Get atoms types field value on blur or ENTER pressed.
 * If field empty return to default atoms types
 */
const getAtomsTypes = (): void => {

    resetNodeAlert();
    if(atomsTypes.value === null || atomsTypes.value === "") return;
    sendToNode(id, "types", {atomsTypes: atomsTypes.value});
};

/**
 * On change of the measurement unit
 */
const setUseBohr = (): void => {

    sendToNode(id, "bohr", {useBohr: useBohr.value});
};

/**
 * On change of the read hydrogen
 */
const setReadHydrogen = (): void => {

    sendToNode(id, "hydrogen", {readHydrogen: readHydrogen.value});
};

/**
 * On change of the energy per atom in file
 */
const setEnergyPerAtom = (): void => {

    sendToNode(id, "per-atom", {energyPerAtom: energyPerAtom.value});
};

/**
 * On change of the append file status
 */
const setAppendFile = (): void => {

    if(appendFile.value) {

        // Clean the labels of the file selectors
        label1.value = "";
        label2.value = "";
    }
    sendToNode(id, "append", {appendFile: appendFile.value});
};

// > Load structure file
/**
 * Start loading a structure file
 *
 * @param filename - Selected filename
 */
const selectedFile = (filename: string): void => {

    countSteps.value = 1;
    step.value = 1;
    inProgress.value = true;
    resetNodeAlert();

    askNode(id, "read", {
            format: format.value,
            fileToRead: filename,
            atomsTypes: atomsTypes.value,
            useBohr: useBohr.value,
        })
        .then((params) => {
            if(params.error) throw Error(params.error as string);
            countSteps.value = params.countSteps as number ?? 1;
            inProgress.value = false;
            resetCamera();
            appendFile.value = false;
            stepRange.value[0] = 1;
            stepRange.value[1] = countSteps.value;
        })
        .catch((error: Error) => {
            inProgress.value = false;
            showNodeAlert(`Error loading file: ${error.message}`, "structureReader");
        });
};

// > Drop structure file
/**
 * Start loading a dropped structure file
 *
 * @param content - Dropped file content
 */
const droppedFile = (content: string, filename: string): void => {

    step.value = 1;
    inProgress.value = true;
    resetNodeAlert();

    askNode(id, "read-dropped", {
            format: format.value,
            fileContent: content,
            atomsTypes: atomsTypes.value,
            useBohr: useBohr.value,
            filename
        })
        .then((params) => {
            if(params.error) throw Error(params.error as string);
            countSteps.value = params.countSteps as number ?? 1;
            inProgress.value = false;
            resetCamera();
            appendFile.value = false;
            stepRange.value[0] = 1;
            stepRange.value[1] = countSteps.value;
        })
        .catch((error: Error) => {
            inProgress.value = false;
            showNodeAlert(`Error loading dropped file: ${error.message}`, "structureReader");
        });
};

/**
 * Start loading a dropped auxiliary file
 *
 * @param content - Dropped file content
 */
const droppedAuxFile = (content: string): void => {

    askNode(id, "aux-dropped", {
            format: format.value,
            auxFileContent: content,
        })
        .then((params) => {
            if(params.error) throw Error(params.error as string);
            countSteps.value = params.countSteps as number ?? 1;
            stepRange.value[0] = 1;
            stepRange.value[1] = countSteps.value;
        })
        .catch((error: Error) => {
            showNodeAlert(`Error loading dropped auxiliary file: ${error.message}`, "structureReader");
        });
};

// > Load auxiliary file
/**
 * Start loading an auxiliary file
 *
 * @param filename - Selected auxiliary filename
 */
const selectedAuxFile = (filename: string): void => {

    askNode(id, "aux", {
            format: format.value,
            auxFileToRead: filename,
        })
        .then((params) => {
            if(params.error) throw Error(params.error as string);
            countSteps.value = params.countSteps as number ?? 1;
            stepRange.value[0] = 1;
            stepRange.value[1] = countSteps.value;
        })
        .catch((error: Error) => {
            showNodeAlert(`Error loading auxiliary file: ${error.message}`, "structureReader");
        });
};

// > Set filters
/**
 * Create the file selector filter for the given format
 *
 * @param fileFormat - Format for which a file selector filter should be retrieved
 * @returns JSON encoded filter
 */
const filterFromFormat = (fileFormat: string): string => {

    let filter: FileFilter[];
	switch(fileFormat) {
		case "CHGCAR":
			filter = [{name:       "CHGCAR",
                       extensions: ["chgcar"]}];
            break;
		case "CIF":
			filter = [{name:       "CIF",
                       extensions: ["cif"]}];
            break;
		case "DL_POLY HISTORY":
			filter = [{name:       "DL_POLY HISTORY",
                       extensions: ["history"]}];
            break;
    	case "Gaussian Cube":
			filter = [{name:       "Gaussian Cube",
                       extensions: ["cube"]}];
            break;
    	case "LAMMPS":
			filter = [{name:       "LAMMPS",
                       extensions: ["lmp"]}];
            break;
    	case "LAMMPStrj":
			filter = [{name:       "LAMMPStrj",
                       extensions: ["lammpstrj"]}];
            break;
    	case "PDB":
			filter = [{name:       "PDB",
                       extensions: ["pdb", "ent"]}];
            break;
		case "POSCAR":
		case "POSCAR + XDATCAR":
		case "POSCAR + CP2K":
        case "POSCAR + ENERGY":
			filter = [{name:       "POSCAR",
                       extensions: ["poscar", "poscars", "contcar", "vasp"]}];
            break;
		case "Quantum ESPRESSO":
			filter = [{name:       "Quantum ESPRESSO",
                       extensions: ["in"]}];
            break;
		case "Shel-X":
			filter = [{name:       "Shel-X",
                       extensions: ["res", "ins"]}];
            break;
		case "XDATCAR5":
			filter = [{name:       "XDATCAR5",
                       extensions: ["xdatcar", "xdatcar5"]}];
            break;
		case "XYZ":
			filter = [{name:       "XYZ",
                       extensions: ["xyz"]}];
            break;
        default:
            filter = [];
            break;
	}

    // Adding the default entry at the end
    filter.push({name: "All", extensions: ["*"]});

    return JSON.stringify(filter);
};

// Add loaded file to the window title
const stopWatcher5 = watch(label1, () => {setFileInTitle(label1.value);});

/** Data for formats that have an auxiliary file */
const auxSetup = computed(() => {

    switch(format.value) {
        case "POSCAR + ENERGY":
        case "POSCAR + CP2K":
            return {
                hasAux: true,
                title: "Select ENERGY file",
                label: "Select or drop ENERGY file",
                filter: '[{"name":"ENERGY","extensions":["energy","enthalpy"]},{"name":"All","extensions":["*"]}]',
            };
        case "POSCAR + XDATCAR":
            return {
                hasAux: true,
                title: "Select XDATCAR file",
                label: "Select or drop XDATCAR file",
                filter: '[{"name":"XDATCAR","extensions":["xdatcar"]},{"name":"All","extensions":["*"]}]',
            };
        default:
            return {
                hasAux: false,
                title: "",
                label: "",
                filter: "",
            };
    }
});

/**
 * Restore the original atom types from file if present
 * when cleaning the atom types field
 */
const clearAtomTypes = (): void => {

    resetNodeAlert();

    // Ignore uninformative response. Error is already handled in main
    askNode(id, "species")
        .catch((error: Error) => {
            showNodeAlert(`Error reloading file: ${error.message}`, "structureReader");
        });
};

/** Limit the step inside the step range */
const stopWatcher6 = watch(stepRange, () => {

    if(step.value < stepRange.value[0]) step.value = stepRange.value[0];
    else if(step.value > stepRange.value[1]) step.value = stepRange.value[1];
},
{deep: true});

/**
 * Reset the step range to the full count of steps
 */
const resetRange = (): void => {
    stepRange.value[0] = 1;
    stepRange.value[1] = countSteps.value;
};

/**
 * Load the queried prototype
 *
 * @param idx - Index of the selected structure to display
 */
const startPrototypeQuery = (idx: number | null): void => {

    if(idx === null) return;

    // Retrieve prototype
    askNode(id, "proto", {idx})
        .then((result) => {

            if(result.error) throw Error(result.error as string);
            mineral.value = result.mineral as string ?? "";
            aflowTag.value = result.aflow as string ?? "";
            strukturbericht.value = result.strukturbericht as string ?? "";
            pearson.value = result.pearson as string ?? "";
            resetCamera();
            setFileInTitle("prototype: " +
                           mineral.value.replaceAll(/<\/?sub>/gu, ""));
        })
        .catch((error: Error) => {
            showNodeAlert(error.message, "structureReader");
        });
};

/**
 * Load the queried collection item
 *
 * @param idx - Index of the selected structure to show
 */
const startCollectionQuery = (idx: number | null): void => {

    if(idx === null) return;

    askNode(id, "collection", {idx})
        .then((result) => {

            if(result.error) throw Error(result.error as string);
            setFileInTitle("collection: " +
                           (result.name as string).replaceAll(/<\/?sub>/gu, ""));
        })
        .catch((error: Error) => {
            showNodeAlert(error.message, "structureReader");
        });
};

// Cleanup
onUnmounted(() => {
    stopWatcher1();
    stopWatcher2();
    stopWatcher3();
    stopWatcher4();
    stopWatcher5();
    stopWatcher6();
});

/**
 * Clear error messages
 */
const clearErrors = (): void => {
    resetNodeAlert();
    prototypeQuery.value = undefined;
};

const styleVisibility = computed<Record<string, string>>(() => ({visibility: speed.value===0? "hidden" : "visible"}));

</script>


<template>
<v-container class="container">

  <v-select v-model="format" label="File format"
            :items="fileFormats" class="my-4"
            @update:model-value="setFormat" />

  <v-container v-if="showPrototypes" class="pa-0">
    <v-autocomplete v-model="prototypeQuery" label="Prototype query"
                  :items="prototypesList" item-title="title" item-value="idx"
                  :auto-select-first="true" :hide-details="true"
                  :clearable="true" no-data-text="No prototype found" spellcheck="false"
                  @update:modelValue="startPrototypeQuery"
                  @click:clear="clearErrors"/>
    <v-label v-if="prototypeQuery!==undefined"
             class="result-label bigger-result pb-1 mt-4 ml-4 mb-1"
             v-html="mineral" />
    <div v-if="prototypeQuery!==undefined" class="ml-4">
        <div class="mt-3 no-select">aflow:</div>
        <div class="result">{{ aflowTag }}</div>
        <div class="mt-2 no-select">strukturbericht:</div>
        <div class="result" v-html="strukturbericht ? strukturbericht.replace(/_([^_]+)$/, '<sub>$1</sub>') : '&nbsp;'" />
        <div class="mt-2 no-select">pearson:</div>
        <div class="result">{{ pearson }}</div>
    </div>
  </v-container>
  <v-container v-else-if="showCollection" class="pa-0">
    <v-autocomplete v-model="collectionQuery" label="Collection query"
                  :items="collectionList" item-title="title" item-value="idx"
                  :auto-select-first="true" :hide-details="true"
                  :clearable="true" no-data-text="No entry found" spellcheck="false"
                  @update:modelValue="startCollectionQuery"
                  @click:clear="clearErrors"/>
  </v-container>
  <v-container v-else class="pa-0">

    <v-text-field v-if="needsAtomTypes(format)" v-model.trim="atomsTypes"
                  label="Atoms types"
                  placeholder="Space separated list" class="mb-6"
                  hide-details="auto"
                  clearable spellcheck="false"
                  @blur="getAtomsTypes" @keyup.enter="getAtomsTypes"
                  @click:clear="clearAtomTypes"/>
    <v-switch v-model="appendFile"
              label="Append" class="ml-2 mt-4"
              @update:model-value="setAppendFile" />

    <select-file v-model="label1" :disabled="format === ''"
                label="Select or drop input file"
                title="Select input file"
                :filter="filterFromFormat(format)"
                @selected="selectedFile"
                @dropped="droppedFile" />

    <v-switch v-if="format === 'POSCAR + ENERGY'" v-model="energyPerAtom"
              label="File has energy per atom" class="ml-2 mt-2"
              @update:model-value="setEnergyPerAtom" />

    <select-file v-if="auxSetup.hasAux" v-model="label2"
                :filter="auxSetup.filter"
                :label="auxSetup.label"
                :title="auxSetup.title"
                @selected="selectedAuxFile"
                @dropped="droppedAuxFile" />

    <v-switch v-else-if="format === 'Gaussian Cube'" v-model="useBohr"
              label="Use Bohr units" class="ml-2 mt-0" @update:model-value="setUseBohr" />
    <v-switch v-else-if="format === 'PDB'" v-model="readHydrogen"
              label="Read hydrogens" class="ml-2 mt-0" @update:model-value="setReadHydrogen" />
    <v-container v-if="countSteps > 1" class="ml-4 pa-0 mt-6 pt-4">
      <enable-capture />
      <v-row class="pl-0 mt-0">
        <v-switch v-model="loopSteps" label="Loop" class="mr-5 mb-6" />
        <v-switch v-model="stepBackward" label="Reverse" class="mb-6" />
        <v-number-input v-model="stepIncrement" label="Increment" :min="1"
                        :precision="0" class="ml-3 mr-4" />
      </v-row>
      <v-row class="ml-0 d-flex ga-1 align-center">
        <v-label class="no-select pb-4 ml-n2 mt-n2 flex-1-1">{{ `Step ${step}/${stepRange[1]-stepRange[0]+1}` }}</v-label>
        <v-label v-if="stepRange[0] > 1 || stepRange[1] < countSteps"
                class="no-select pb-4 mt-n2">
                {{ `Range ${stepRange[0]} — ${stepRange[1]}` }}</v-label>
        <v-icon-btn v-if="stepRange[0] > 1 || stepRange[1] < countSteps" variant="plain"
              class="mr-6 mt-n6" icon="mdi-arrow-expand-horizontal" @click="resetRange" />
      </v-row>
      <v-slider v-model="step" min="1" :max="countSteps" step="1" class="mr-9"
                :style="styleVisibility"/>
      <v-range-slider v-model="stepRange" min="1" :max="countSteps" step="1" strict class="mr-9 mt-n6"/>
      <v-row class="mr-8 mt-n2">
        <v-spacer />
        <v-icon-btn v-ripple :disabled="step <= stepRange[0]"
                    icon="mdi-chevron-double-left"
                    @click="step = stepRange[0]" />
        <v-icon-btn v-ripple :disabled="step <= stepRange[0]"
                    icon="mdi-chevron-left"
                    @click="deltaStep(-1)" />
        <v-icon-btn v-ripple
                    :icon="running ? 'mdi-stop' : 'mdi-play'"
                    @click="togglePlay" />
        <v-icon-btn v-ripple :disabled="step >= stepRange[1]"
                    icon="mdi-chevron-right"
                    @click="deltaStep(1)" />
        <v-icon-btn v-ripple :disabled="step >= stepRange[1]"
                    icon="mdi-chevron-double-right"
                    @click="step = stepRange[1]; running = false" />
        <v-spacer />
      </v-row>

      <titled-slot title="Speed:" inline class="mt-6 mb-6 ml-0 ts">
        <v-btn-toggle v-model="speed" mandatory @update:modelValue="checkRenderingSpeed">
          <v-btn color="red">Max</v-btn>
          <v-btn>Fast</v-btn>
          <v-btn>Medium</v-btn>
          <v-btn>Slow</v-btn>
        </v-btn-toggle>
      </titled-slot>
    </v-container>

  </v-container>
  <node-alert node="structureReader" class="mt-4"/>
</v-container>
</template>


<style scoped>
.ts :deep(label) {
  margin-right: 4px;
}

:deep(sub) {
  position: relative;
  bottom: -0.5rem;
}

.result {
  color: #00C853 !important;
  opacity: 1 !important;
}

</style>
