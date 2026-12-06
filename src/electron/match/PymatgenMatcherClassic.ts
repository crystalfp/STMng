/**
 * Match current structure to structures in the original prototypes collection
 *
 * @packageDocumentation
 *
 * @author Mario Valle "mvalle at ikmail.com"
 * @since 2026-12-02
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
import {existsSync, readFileSync} from "node:fs";
import {publicDirPath} from "../modules/GetPublicPath";
import {getReducedStructure, getPrimitiveStructure} from "./Structure";
import {StructureMatcher} from "./StructureMatcher";
import {snlToStructure} from "./ConvertStructure";
import type {PrototypeEntry, SNL, AdjunctMap, LibraryEntry,
			 Prototype, PrototypeTags} from "./types";
import type {PrototypeStructure} from "../modules/StructureCollection";

// Cached data from files
let cachedAflowPrototypes: PrototypeEntry[] = [];
let cachedAflowSourcePrototypes: LibraryEntry[] = [];
const aflowAdjunctMap = new Map<string, AdjunctMap>();

/**
 * Load the cached files
 */
const cachePymatgenSet = (): void => {

	if(cachedAflowPrototypes.length > 0) return;

	const filePath = publicDirPath("aflow_prepared_prototypes.json");
	const adjunctPath = publicDirPath("mineral_overrides.json");
	const prototypesPath = publicDirPath("aflow_prototypes.json");

	const aflowPrototypeLibraryRaw = readFileSync(filePath, "utf8");
	cachedAflowPrototypes = JSON.parse(aflowPrototypeLibraryRaw) as PrototypeEntry[];
	if(cachedAflowPrototypes.length === 0) throw Error("No prototypes loaded");

	if(existsSync(adjunctPath)) {
		const adjunctRaw = readFileSync(adjunctPath, "utf8");
		if(adjunctRaw) {
			const adjunct = JSON.parse(adjunctRaw) as Record<string, AdjunctMap>;
			for(const entry in adjunct) aflowAdjunctMap.set(entry, adjunct[entry]);
		}
	}

	const rawResult = readFileSync(prototypesPath, "utf8");
	cachedAflowSourcePrototypes = JSON.parse(rawResult) as LibraryEntry[];
};

/**
 * Matcher that provides the original code and data from Pymatgen
 */
export class PymatgenMatcherClassic {

	private readonly initialLtol: number;
	private readonly initialStol: number;
	private readonly initialAngleTol: number;

	/**
	 * Initialize the prototype matcher.
	 *
	 * Tolerances as defined in StructureMatcher. Tolerances will be
     * gradually decreased until only a single match is found (if possible).
	 *
	 * @param initialLtol - Fractional length tolerance
	 * @param initialStol - Site tolerance
	 * @param initialAngleTol - Angle tolerance
	 */
	constructor(initialLtol = 0.2,
        		initialStol = 0.3,
        		initialAngleTol = 5) {

		this.initialLtol = initialLtol;
		this.initialStol = initialStol;
		this.initialAngleTol = initialAngleTol;

		// Cache Pymatgen prototypes set
		cachePymatgenSet();
	}

	/**
	 * Match input structure to the list of prototypes
	 *
	 * @param sm - The structure matcher class instance
	 * @param reducedStructure - The reduced structure from the input one
	 * @returns List of found prototypes
	 */
	private static matchPrototype(sm: StructureMatcher, reducedStructure: SNL): Prototype[] {

        const tags: Prototype[] = [];
		let idx = 0;
		for(const entry of cachedAflowPrototypes) {

			// Adapt to the preprocessed format of the aflow library
			const snl = {lattice: entry.structure.lattice, sites: entry.structure.sites};

			// Since both structures are already reduced, we can skip the structure reduction step
            const match = sm.fitAnonymous(snl, reducedStructure, true);
            if(match?.length) tags.push({idx, tags: entry.tags});
			++idx;
		}
        return tags;
	}

	/**
	 * Get prototype(s) structures for a given input structure
	 *
	 * If you use this method in your work, please cite the appropriate AFLOW publication:
	 *
	 *	Mehl, M. J., Hicks, D., Toher, C., Levy, O., Hanson, R. M., Hart, G., & Curtarolo,
	 *	S. (2017). The AFLOW library of crystallographic prototypes: part 1. Computational
	 *	Materials Science, 136, S1-S828. https://doi.org/10.1016/j.commatsci.2017.01.017
	 *
	 * @param snl - The structure in SNL format
	 * @returns A list of dicts with keys "snl" for the matched prototype and
	 *              "tags", a dict of tags ("mineral", "strukturbericht" and "aflow") of that
	 *              prototype. This should be a list containing just a single entry, but it is
	 *              possible a material can match multiple prototypes.
	 */
	getPrototypes(snl: SNL): Prototype[] {

		const reducedStructure = getReducedStructure(snl);
		const primitiveStructure = getPrimitiveStructure(reducedStructure);

		const sm = new StructureMatcher(
			this.initialLtol,
            this.initialStol,
            this.initialAngleTol,
		);

		let prototypes = PymatgenMatcherClassic.matchPrototype(sm, primitiveStructure);
        while(prototypes.length > 1) {

			sm.ltol *= 0.8;
            sm.stol *= 0.8;
            sm.angleTol *= 0.8;
            const prototypes1 = PymatgenMatcherClassic.matchPrototype(sm, primitiveStructure);

			if(prototypes1.length === 0) break;
			prototypes = prototypes1;
            if(sm.ltol < 0.01) break;
		}

		return prototypes;
	}

	/**
	 * Get tags
	 *
	 * @param idx - Index in the list of prototypes
	 * @returns The corresponding tags or undefine if index out of range
	 */
	static getPrototypeTags(idx: number): PrototypeTags | undefined {

		if(idx < 0 || idx >= cachedAflowSourcePrototypes.length) return undefined;
		const proto = cachedAflowSourcePrototypes[idx];
		return proto ? PymatgenMatcherClassic.correctTags(proto.tags.aflow, proto.tags) : undefined;
	}

	/**
	 * Correct the tags entry if needed
	 *
	 * @param aflow - aflow UID of the entry
	 * @param tags - Tags from the Pymatgen file
	 * @returns Tags with the correction from the mineral overrides
	 */
	private static correctTags(aflow: string, tags: PrototypeTags): PrototypeTags {

		const correction = aflowAdjunctMap.get(aflow);
		if(correction) {
			let mineral = correction.m ?? tags.mineral;
			mineral = mineral ? mineral.replaceAll(/\\.\{(.)\}/gu, "$1") : "—";
			return {
				pearson: correction.p ?? tags.pearson,
				aflow,
				strukturbericht: correction.s ?? tags.strukturbericht,
				mineral
			};
		}

		const mineral = tags.mineral ? tags.mineral.replaceAll(/\\.\{(.)\}/gu, "$1") : "—";
		return {
			pearson: tags.pearson,
			aflow,
			strukturbericht: tags.strukturbericht,
			mineral
		};
	}

	/**
	 * Get prototype for a given UID formatted for reader
	 *
	 * @param idx - Index in the full collections list
	 * @returns Prototype data as ordinary structure (undefined if not found)
	 */
	static prototypeGetStructure(idx: number): PrototypeStructure | undefined {

		const proto = cachedAflowSourcePrototypes[idx];
		if(!proto) return undefined;

		const tags = PymatgenMatcherClassic.correctTags(proto.tags.aflow, proto.tags);

		return {
			pearson: tags.pearson,
			aflow: proto.tags.aflow,
			strukturbericht: tags.strukturbericht,
			name: tags.mineral,
			structure: snlToStructure(proto.snl)
		};
	}
}
