/**
 * Interface to the fingerprint and pymatgen based collection matchers.
 *
 * @packageDocumentation
 *
 * @author Mario Valle "mvalle at ikmail.com"
 * @since 2026-10-25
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
import {NodeCore} from "../modules/NodeCore";
import {createOrUpdateSecondaryWindow, isSecondaryWindowOpen,
		sendToSecondaryWindow} from "../modules/WindowsUtilities";
import {getAtomData, getAtomicSymbol} from "../modules/AtomData";
import {markDuplicates} from "../modules/MarkDuplicates";
import {hasNoUnitCell} from "../modules/Helpers";
import {sendToClient} from "../modules/ToClient";
import {getStructure, collectionsGetNearestStructures, getMetadata,
		getMetadataAtPosition, getOneDistance} from "../modules/StructureCollection";
import {fingerprintingOganovValle} from "../fingerprint/OganovValleFingerprint";
import {PymatgenMatcher} from "../match/PymatgenMatcher";
import {PymatgenMatcherClassic} from "../match/PymatgenMatcherClassic";
import {structureToSNL} from "../match/ConvertStructure";
import type {Structure, ChannelDefinition, CtrlParams, Atom, Crystal,
			 PrototypeAtomsData, FingerprintingParameters} from "@/types";

export class FindSimilar extends NodeCore {

	private structure: Structure | undefined;
	private formula = "";

	private readonly idCollections: number[] = [];
	private readonly titleCollections: string[] = [];
	private readonly distances: number[] = [];
	private readonly isPrototype: number[] = [];
	private readonly aflow: string[] = [];

	// Mirror of the UI reactive state
	private readonly state = {
		enabled: false,
    	method: "cfp",
		numberMatches: 3,
		lengthTolerance: 0.2,
		siteTolerance: 0.3,
		angleTolerance: 5
	};

	private readonly channels: ChannelDefinition[] = [
		{name: "init",		type: "invoke", callback: this.channelInit.bind(this)},
		{name: "info",		type: "send",	callback: this.channelInfo.bind(this)},
		{name: "state",		type: "send",	callback: this.channelState.bind(this)},
		{name: "show",		type: "invoke",	callback: FindSimilar.channelShow.bind(this)},
		{name: "matches",	type: "send",	callback: this.channelMatches.bind(this)},
	];

	/**
	 * Create the node
	 *
	 * @param id - The node ID
	 */
	constructor(id: string) {
		super(id);
		NodeCore.setupChannels(id, this.channels);
	}

	description(): string {
		return "Matches input structure against two collections of structures: known crystallographic “Prototypes” structures from the Encyclopedia of crystallographic prototypes and a “Collection” of interesting structures from various sources";
	}

	// > Load/save status
	saveStatus(): string {

		return `"${this.id}": ${JSON.stringify(this.state)}`;
	}

	private initializeState(params: CtrlParams): void {

   	    this.state.enabled = params.enabled as boolean ?? false;
        this.state.method = params.method as string ?? "cfp";
        this.state.numberMatches = params.numberMatches as number ?? 3;
        this.state.lengthTolerance = params.lengthTolerance as number ?? 0.2;
        this.state.siteTolerance = params.siteTolerance as number ?? 0.3;
        this.state.angleTolerance = params.angleTolerance as number ?? 5;
	}

	loadStatus(params: CtrlParams): void {

		this.initializeState(params);
	}

	// > Input structure
	override fromPreviousNode(data: Structure): void {

		if(!data?.atoms.length) return;
		this.structure = data;
		if(!this.state.enabled) return;
		const {atoms, crystal} = this.structure;
		const {basis, spaceGroup} = crystal;

		if(hasNoUnitCell(basis)) {
			sendToClient(this.id, "load-info", {error: "Structure has no unit cell"});
			this.formula = "";
			return;
		}

		// Remove duplicate and outside unit cell atoms
		const duplicates = markDuplicates(atoms, crystal);

		this.formula = FindSimilar.getChemicalFormula(this.structure, duplicates);

		sendToClient(this.id, "load-info", {formula: this.formula, spaceGroup});

		this.findSimilar();

		if(!this.state.enabled || !isSecondaryWindowOpen("/matches")) return;

		const dataToSend: CtrlParams = {
			id: this.id,
			idCollections: this.idCollections,
			titleCollections: this.titleCollections,
			distances: this.distances,
			aflow: this.aflow,
			isPrototype: this.isPrototype,
			spaceGroup: this.structure.crystal.spaceGroup,
			formula: this.formula
		};

		sendToSecondaryWindow("/matches", dataToSend);
	}

	// > Computation
	/**
	 * Compute fingerprint of the input structure
	 *
	 * @param atoms - Input structure atoms
	 * @param crystal - Input structure crystal data
	 * @param duplicates - True for atoms that should be ignored
	 * @returns The fingerprint
	 */
	private static computeFingerprint(atoms: Atom[],
							   		  crystal: Crystal,
							   		  duplicates: boolean[]): Float64Array {

		// Should be the same values set in the preprocessor
		const params: FingerprintingParameters = {

			method: 0,
			areNanoclusters: false,
			cutoffDistance: 20,
			binSize: 0.06,
			peakWidth: 0.02,
			processParallelism: false
		};

		// Compute the effective number of atoms
		let natoms = 0;
		for(let i=0; i < atoms.length; ++i) {

			if(!duplicates[i]) ++natoms;
		}

		const basis: Float64Array = new Float64Array(9);
		const positions: Float64Array = new Float64Array(natoms*3);
		const atomsZ: Int32Array = new Int32Array(natoms);

		for(let i=0; i < 9; ++i) {
			basis[i] = crystal.basis[i];
		}

		for(let i=0, j=0, j3=0; i < atoms.length; ++i) {

			if(duplicates[i]) continue;

			atomsZ[j++] = 1;
			positions[j3++] = atoms[i].position[0] - crystal.origin[0];
			positions[j3++] = atoms[i].position[1] - crystal.origin[1];
			positions[j3++] = atoms[i].position[2] - crystal.origin[2];
		}

		const result = fingerprintingOganovValle(params, basis, natoms, positions, atomsZ);

		return result.fingerprint;
	}

	/**
	 * Find similar structures
	 */
	private findSimilar(): void {

		const emptyResult = {
			idCollections: [],
			titleCollections: [],
			distances: [],
			isPrototype: [],
			aflow: [],
		};

		// Nothing to do
		if(!this.state.enabled ||
		   !this.structure?.atoms.length ||
		   	hasNoUnitCell(this.structure.crystal.basis)) {

			sendToClient(this.id, "results", emptyResult);

			return;
		}

		const {atoms, crystal} = this.structure;

		// Remove duplicate and outside unit cell atoms
		const duplicates = markDuplicates(atoms, crystal);

		this.formula = FindSimilar.getChemicalFormula(this.structure, duplicates);

		// Prepare the data for the client
		this.idCollections.length = 0;
		this.titleCollections.length = 0;
		this.distances.length = 0;
		this.isPrototype.length = 0;
		this.aflow.length = 0;

		if(this.state.method === "cfp") {

			// Compute the input structure fingerprint
			const fp = FindSimilar.computeFingerprint(atoms, crystal, duplicates);

			// Find similar
			const results = collectionsGetNearestStructures(fp, this.state.numberMatches);

			for(const {title, id, distance} of results) {

				const entry = getMetadata(id);
				if(!entry) continue;

				this.titleCollections.push(title);
				this.idCollections.push(id);
				this.distances.push(distance);

				this.aflow.push(entry.proto ? entry.aflow ?? "" : "");
				this.isPrototype.push(entry.proto ? 1 : 0);
			}
		}
		else if(this.state.method === "classic") {

			// Use the original pymatgen method
			const matcher = new PymatgenMatcherClassic(this.state.lengthTolerance,
													   this.state.siteTolerance,
													   this.state.angleTolerance);

			// Convert STMng Structure to Pymatgen SNL
			const snl = structureToSNL(this.structure, duplicates);
			if(!snl) {
				sendToClient(this.id, "results", emptyResult);
				return;
			}
			const prototypes = matcher.getPrototypes(snl);
			if(prototypes.length === 0) {
				sendToClient(this.id, "results", emptyResult);
				return;
			}

			const len = Math.min(prototypes.length, this.state.numberMatches);
			for(let i=0; i < len; ++i) {

				const proto = prototypes[i];
				const tags = PymatgenMatcherClassic.getPrototypeTags(proto.idx);
				if(!tags) continue;

				this.titleCollections.push(tags ? tags.mineral : "—");
				this.idCollections.push(proto.idx);
				this.distances.push(-1);

				this.aflow.push(tags.aflow ? tags.aflow ?? "" : "");
				this.isPrototype.push(1);
			}
		}
		else {

			// Use pymatgen method
			const matcher = new PymatgenMatcher(this.state.lengthTolerance,
												this.state.siteTolerance,
												this.state.angleTolerance);

			// Convert STMng Structure to Pymatgen SNL
			const snl = structureToSNL(this.structure, duplicates);
			if(!snl) {
				sendToClient(this.id, "results", emptyResult);
				return;
			}
			const idx = matcher.getPrototypes(snl);
			if(idx.length === 0) {
				sendToClient(this.id, "results", emptyResult);
				return;
			}

			// Compute the input structure fingerprint
			const fp = FindSimilar.computeFingerprint(atoms, crystal, duplicates);

			const len = Math.min(idx.length, this.state.numberMatches);
			for(let i=0; i < len; ++i) {

				const entry = getMetadataAtPosition(idx[i]);
				if(!entry) continue;

				const distance = getOneDistance(fp, idx[i]);

				this.titleCollections.push(entry.title);
				this.idCollections.push(entry.id);
				this.distances.push(distance);

				this.aflow.push(entry.proto ? entry.aflow ?? "" : "");
				this.isPrototype.push(entry.proto ? 1 : 0);
			}
		}

		// Order by increasing distances
		const order = this.distances
								.map((d, idx) => ({d, idx}))
								.toSorted((a, b) => a.d - b.d)
								.map((e) => e.idx);

		sendToClient(this.id, "results", {
			idCollections: this.idCollections,
			titleCollections: this.titleCollections,
			distances: this.distances,
			isPrototype: this.isPrototype,
			aflow: this.aflow,
			order
		});
	}

	/**
	 * Get the input structure empirical formula
	 *
	 * @param structure - Input structure
	 * @param duplicates - Atoms marked as duplicates and thus ignored
	 * @returns HTML string with the structure empirical formula
	 */
	private static getChemicalFormula(structure: Structure | undefined,
									  duplicates: boolean[]): string {

		if(!structure || structure.atoms.length === 0) return "";

		const species = new Map<number, number>();
		let idx = 0;
		for(const {atomZ} of structure.atoms) {
			if(duplicates[idx++]) continue;

			species.set(atomZ, species.has(atomZ) ? species.get(atomZ)! + 1 : 1);
		}
		let formula = "";
		for(const [k, v] of species) {

			const sub = v === 1 ? "" : `<sub>${v}</sub>`;
			const atomType = getAtomicSymbol(k);
			formula += `${atomType}${sub}`;
		}
		return formula;
	}

	/**
	 * Format the atoms for display
	 *
	 * @param atoms - Structure atoms
	 * @returns JSON formatted string with atoms for the visualizer
	 */
	private static formatAtoms(atoms: Atom[]): string {

		const out: PrototypeAtomsData = {
			positions: [],
			labels: [],
			radius: [],
			color: [],
		};

		for(const {position, label, atomZ} of atoms) {

			out.positions.push(...position);
			out.labels.push(label);

			const ad = getAtomData(atomZ);
			out.radius.push(ad.rCov);
			out.color.push(ad.color);
		}

		return JSON.stringify(out);
	}

	// > Channel handlers
	/**
	 * Channel handler for UI initialization
	 *
	 * @returns Parameters to initialize the user interface
	 */
	private channelInit(): CtrlParams {

		return {
			enabled: this.state.enabled,
			method: this.state.method,
        	numberMatches: this.state.numberMatches,
			lengthTolerance: this.state.lengthTolerance,
			siteTolerance: this.state.siteTolerance,
			angleTolerance: this.state.angleTolerance
		};
	}

	/**
	 * Channel handler for saving the UI status and start computation
	 *
	 * @param params - Status from client
	 */
	private channelState(params: CtrlParams): void {

		this.initializeState(params);

		this.findSimilar();
	}

	/**
	 * Channel handler for getting input structure data
	 */
	private channelInfo(): void {

		if(!this.structure) return;

		const {crystal} = this.structure;
		const {spaceGroup} = crystal;

		sendToClient(this.id, "load-info", {formula: this.formula, spaceGroup});
	}

	/**
	 * Channel handler for display the structure matched
	 *
	 * @param params - Params from the client
	 * @returns Params with the operation status
	 */
	private static channelShow(params: CtrlParams): CtrlParams {

		const id = params.id as number;
		if(id === undefined) return {result: "Empty file ID"};

		let dataForClient: CtrlParams;

		if(params.classic) {
			const prototype = PymatgenMatcherClassic.prototypeGetStructure(id);
			if(prototype === undefined) {
				const message = `File for Aflow "${id}" not found`;
				return {error: message};
			}

			dataForClient = {
				aflow: id,
				pearson: prototype.pearson,
				strukturbericht: prototype.strukturbericht,
				mineral: prototype.name,
				matrix: prototype.structure.crystal.basis,
				atoms: FindSimilar.formatAtoms(prototype.structure.atoms)
			};
		}
		else {
			const result = getStructure(id);
			if(result === undefined) {
				const message = `File for ID "${id}" not found`;
				return {error: message};
			}
			dataForClient = result.proto ?
				{
					aflow: result.aflow,
					pearson: result.pearson ?? "",
					strukturbericht: result.strukturbericht ?? "",
					mineral: result.title,
					matrix: result.structure.crystal.basis,
					atoms: FindSimilar.formatAtoms(result.structure.atoms)
				} : {
					matrix: result.structure.crystal.basis,
					atoms: FindSimilar.formatAtoms(result.structure.atoms),
					mineral: result.title,
				};
		}
		createOrUpdateSecondaryWindow({
			routerPath: "/prototype",
			width: 1400,
			height: 900,
			title: "Structure from collections",
			data: dataForClient
		});

		return {result: "Success!"};
	}

	/**
	 * Channel handler for opening a secondary window with matches
	 */
	private channelMatches(): void {

		const dataToSend: CtrlParams = {
			id: this.id,
			idCollections: this.idCollections,
			titleCollections: this.titleCollections,
			distances: this.distances,
			aflow: this.aflow,
			isPrototype: this.isPrototype,
			spaceGroup: this.structure!.crystal.spaceGroup,
			formula: this.formula,
			classic: this.state.method === "classic"
		};

		createOrUpdateSecondaryWindow({
			routerPath: "/matches",
			width: 850,
			height: 700,
			title: "Structure matches in prototypes and collection",
			data: dataToSend
		});
	}
}
