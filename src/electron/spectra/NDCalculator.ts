/**
 * Computes the Neutron diffraction spectra of a crystal structure.
 *
 * @packageDocumentation
 *
 * @author Mario Valle "mvalle at ikmail.com"
 * @since 2026-12-08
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

import type {Structure} from "@/types";
import type {DiffractionSpectraResult} from "../spectra/types";

/** Neutron wavelengths in angstroms */
const WAVELENGTHS: Record<string, number> = {
    Thermal: 0.15400,
    Cold:    0.47500,
    Hot:     0.08700,
};

/**
 * Compute the neutron diffraction spectra of a crystal structure
 */
export class NDCalculator {

    /** Wavelength of the neutrons. Defaults to "Thermal", i.e, thermal neutrons */
	private wavelength = WAVELENGTHS.Thermal;

	/**
	 * Returns the list of available neutron wavelengths symbols
	 *
	 * @returns The list of available neutron wavelengths symbols
	 */
	static getWavelengthNames(): string[] {

		return Object.keys(WAVELENGTHS);
	}

	/**
	 * Calculates the diffraction spectra for a structure.
	 *
	 * @param structure - Input structure
     * @param neutronCode - The symbol that identify the wavelength used.
       Defaults to "Thermal", i.e, thermal neutrons.
	 * @param scaled - Whether to return scaled intensities. The maximum peak is set to a value of 100.
       Defaults to true. Use false if you need the absolute values to combine ND plots.
	 * @param thetaLow - Low value for range of two_thetas to calculate in degrees. Defaults to 0.
	 * @param thetaHigh - High value for range of two_thetas to calculate in degrees. Defaults to 90.
     * @param neutronWavelength - Optional wavelength when neutronCode is "Manual"
	 * @returns The computed diffraction spectra
     * @throws Error.
     * Unable to calculate ND pattern as there is no scattering coefficients for specie
	 */
    getDiffractionSpectra(structure: Structure,
                          neutronCode="CuKa",
                          scaled=true,
                          thetaLow=0,
                          thetaHigh=90,
                          neutronWavelength=1.5): DiffractionSpectraResult {

		this.wavelength = 0.15;
		console.log(structure,
					neutronCode,
					scaled,
					thetaHigh,
					thetaLow,
					this.wavelength,
					neutronWavelength);
		return {twoTheta: [], intensity: [], label: []}; // TBD
	}

}
