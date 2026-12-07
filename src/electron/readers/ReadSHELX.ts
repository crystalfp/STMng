/**
 * Reader for Shel-X formatted files
 *
 * @packageDocumentation
 *
 * @author Mario Valle "mvalle at ikmail.com"
 * @since 2024-07-05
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
import {createReadStream} from "node:fs";
import {createInterface} from "node:readline/promises";
import {getAtomicNumber} from "../modules/AtomData";
import {extractBasis, fractionalToCartesianCoordinates} from "../modules/Helpers";
import {EmptyStructure} from "../modules/EmptyStructure";
import type {Structure, Atom, ReaderImplementation} from "@/types";

const notLetter = /^[^A-Z]/u;
const spaces = /\s+/u;
const digits = /\d+/u;
const symm = /^SYMM\s+/u;
// eslint-disable-next-line sonarjs/super-linear-regex
const parenthesized = /\s+\(.+$/u;

export class ReaderSHELX implements ReaderImplementation {

	/**
	 * Read the structures from the file
	 *
	 * @param filename - File to be read
	 * @returns The set of structures read
	 */
	async readStructure(filename: string): Promise<Structure[]> {

		const structures: Structure[] = [new EmptyStructure()];
		let spaceGroup = "";
		let latticeType = 0;
		let ignoreNext = false;

		const reader = createInterface(createReadStream(filename, {encoding: "utf8"}));
		// eslint-disable-next-line @stylistic/keyword-spacing
		for await (const line of reader) {

			const lineUC = line.toUpperCase();
			if(lineUC.startsWith("END")) break;

			// Ignore continuation lines
			if(ignoreNext) {
				ignoreNext = false;
				continue;
			}

			// Ignore keywords and lines starting with blank
			if(notLetter.test(lineUC) ||
				lineUC.startsWith("TITL") ||
				lineUC.startsWith("ZERR") ||
				lineUC.startsWith("SIZE") ||
				lineUC.startsWith("UNIT") ||
				lineUC.startsWith("REM")  ||
				lineUC.startsWith("HKLF") ||
				lineUC.startsWith("OMIT") ||
				lineUC.startsWith("FVAR") ||
				lineUC.startsWith("SFAC")) continue;

			// Get the lines to be used
			if(lineUC.startsWith("SYMM")) {

				const sg = lineUC.replace(parenthesized, "").replace(symm, "");
				if(spaceGroup) spaceGroup += "\n" + sg;
				else spaceGroup = sg;
			}
			else if(lineUC.startsWith("LATT")) {
				latticeType = Number.parseInt(lineUC.slice(5), 10);
			}
			else if(lineUC.startsWith("CELL")) {
				const fields = lineUC.split(spaces);
				if(fields.length < 8) continue;
				const a = Number.parseFloat(fields[2]);
				const b = Number.parseFloat(fields[3]);
				const c = Number.parseFloat(fields[4]);
				const alpha = Number.parseFloat(fields[5]);
				const beta  = Number.parseFloat(fields[6]);
				const gamma = Number.parseFloat(fields[7]);

				structures[0].crystal.basis = extractBasis(a, b, c, alpha, beta, gamma);
			}
			else {
				// Ordinary atom line
				const fields = line.split(spaces);
				if(fields.length < 5) continue;

				// Extract the element type
				const atomZ = getAtomicNumber(fields[0].replace(digits, ""));
				if(atomZ === 0) continue;

				// Fractional coordinates converted to cartesian coordinates
				const fx = Number.parseFloat(fields[2]);
				const fy = Number.parseFloat(fields[3]);
				const fz = Number.parseFloat(fields[4]);
				const position = fractionalToCartesianCoordinates(structures[0].crystal.basis, fx, fy, fz);

				// Add the atom
				const atom: Atom = {atomZ, label: fields[0], chain: "", position};
				structures[0].atoms.push(atom);

				// If the line has a continuation line, mark this to be skipped
				if(lineUC.includes("=")) ignoreNext = true;
			}
		}

		// All lines read. Set the structure space group
		// Cover the case of LATT without SYMM cards
		if(latticeType !== 0) {

			spaceGroup = spaceGroup === "" ? `(${latticeType})x,y,z` : `(${latticeType})${spaceGroup}`;
		}
		structures[0].crystal.spaceGroup = spaceGroup || "P 1";

		return structures;
	}
}
