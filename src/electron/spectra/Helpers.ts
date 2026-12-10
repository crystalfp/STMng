/**
 * Helper functions for XRD and ND spectra.
 *
 * @packageDocumentation
 *
 * @author Mario Valle "mvalle at ikmail.com"
 * @since 2026-12-09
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
/**
 * Verify if two hkl codes are one the permutation of the other
 *
 * @param hkl1 - First hkl code to compare
 * @param hkl2 - Second hkl code to compare
 * @returns True if one is a permutation of the other
 */
const isPermutation = (hkl1: number[], hkl2: number[]): boolean => {

	const thkl1 = hkl1.map((nn) => Math.abs(nn)).toSorted((a, b) => (a - b));
	const thkl2 = hkl2.map((nn) => Math.abs(nn)).toSorted((a, b) => (a - b));

	const len1 = thkl1.length;
	if(len1 !== thkl2.length) return false;
	for(let i=0; i < len1; ++i) if(thkl1[i] !== thkl2[i]) return false;
	return true;
};

/**
 * Get unique families of Miller indices. Families must be permutations of each other
 *
 * @param hkls - ([h, k, l]): List of Miller indices
 * @returns Label for the peak
 */
export const getUniqueFamilies = (hkls: number[][]): string => {

	const unique: Record<string, {idx: number[]; val: number[][]}> = {};
	for(const hkl of hkls) {

		let found = false;
		for(const key in unique) {

			const item = unique[key];
			if(isPermutation(hkl, item.idx)) {
				found = true;
				item.val.push(hkl);
			}
		}
		if(!found) unique[hkl.join(",")] = {idx: hkl, val: [hkl]};
	}

	let out = "";
	for(const key in unique) {

		const item = unique[key];

		// Find the maximum
		item.val.sort((a, b) => {
			const len = a.length;
			for(let i=0; i < len; ++i) {

				if(a[i] !== b[i]) return b[i]-a[i];
			}
			return 0;
		});

		if(out !== "") out += "\n";
		if(item.val.length > 1) {
			out += `(${item.val[0].join(", ")}): ${item.val.length}`;
		}
		else {
			out += `(${item.val[0].join(", ")})`;
		}
	}
	return out;
};
