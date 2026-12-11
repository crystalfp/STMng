/**
 * Computes and display the Diffraction spectra (X-Ray and Neutron) of a crystal structure.
 *
 * @packageDocumentation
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
import {ipcMain, dialog, type BrowserWindow} from "electron";
import {writeFileSync} from "node:fs";
import {NodeCore} from "../modules/NodeCore";
import {XRDCalculator} from "../spectra/XRDCalculator";
import {NDCalculator} from "../spectra/NDCalculator";
import {createOrUpdateSecondaryWindow, isSecondaryWindowOpen,
		sendToSecondaryWindow} from "../modules/WindowsUtilities";
import {sendAlertToClient, sendToClient} from "../modules/ToClient";
import {markDuplicates} from "../modules/MarkDuplicates";
import {hasUnitCell} from "../modules/Helpers";
import type {Structure, CtrlParams, ChannelDefinition} from "@/types";
import type {DiffractionSpectraResult} from "../spectra/types";

/** Points coordinates for the chart */
interface LineCoordinates {
	/** X coordinates */
	x: number[];
	/** Y coordinates */
	y: number[];
}

// Maximum theta range
const THETA_MIN = 0;
const THETA_MAX = 90;

export class DiffractionSpectra extends NodeCore {

	private structure: Structure | undefined;
	private readonly xrd = new XRDCalculator();
	private readonly nd = new NDCalculator();
	private xy: DiffractionSpectraResult = {twoTheta: [], intensity: [], label: []};
	private channelSavePointsOpened = false;
	private channelSavePeaksOpened = false;
	private lineCoordinates: LineCoordinates = {x: [], y: []};
	private win: BrowserWindow | undefined;

	// Mirror of the UI reactive state
	private readonly state = {
		thetaLow: 0,
		thetaHigh: 90,
		width: 0.1,
		wavelengthCode: "CuKa",
		wavelengthNumeric: 1.54184,
		threshold: 3,

		method: "xrd",
		neutronCode: "Thermal",
		neutronWavelength: 0.15400
	};

	private readonly channels: ChannelDefinition[] = [
		{name: "init",    type: "invoke", callback: this.channelInit.bind(this)},
		{name: "open",    type: "send",   callback: this.channelOpen.bind(this)},
		{name: "compute", type: "send",   callback: this.channelCompute.bind(this)},
		{name: "lambda",  type: "invoke", callback: this.channelLambda.bind(this)},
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
		return "Compute and display the X-Ray diffraction spectra for the input structure";
	}

	override fromPreviousNode(data: Structure): void {

		const hasData = Boolean(data) && hasUnitCell(data.crystal.basis);

		// There is the structure so the XRD could be computed
		sendToClient(this.id, "enable", {enableComputation: hasData});
		if(!hasData) return;

		// Now remove duplicates
		const duplicates = markDuplicates(data.atoms, data.crystal);
		this.structure = {
			atoms: [],
			crystal: data.crystal,
			bonds: data.bonds,
			volume: [],
			extra: data.extra
		};
		for(let i=0; i < data.atoms.length; ++i) {
			if(duplicates[i]) continue;
			this.structure.atoms.push(data.atoms[i]);
		}

		if(!isSecondaryWindowOpen("/chart")) return;

		// Compute spectra
		try {
			this.xy = this.state.method === "xrd" ?
							this.xrd.getDiffractionSpectra(this.structure,
														this.state.wavelengthCode,
														THETA_MIN,
														THETA_MAX,
														this.state.wavelengthNumeric) :
							this.nd.getDiffractionSpectra(this.structure,
														this.state.neutronCode,
														THETA_MIN,
														THETA_MAX,
														this.state.neutronWavelength);
		}
		catch(error: unknown) {
			sendAlertToClient(`Error in getDiffractionSpectra: ${(error as Error).message}`);
			return;
		}

		// Compute chart data
		const dataToSend = this.createDataForChart();

		// Update window
		sendToSecondaryWindow("/chart", dataToSend);
	}

	// > Load/save status
	saveStatus(): string {
		return `"${this.id}": ${JSON.stringify(this.state)}`;
	}

	private initializeState(params: CtrlParams): void {
		this.state.threshold = params.threshold as number ?? 3;
		this.state.thetaLow = params.thetaLow as number ?? 0;
		this.state.thetaHigh = params.thetaHigh as number ?? 90;
		this.state.width = params.width as number ?? 0.1;
		this.state.wavelengthCode = params.wavelengthCode as string ?? "CuKa";
		this.state.wavelengthNumeric = params.wavelengthNumeric as number ?? 1.54184;

    	this.state.method = params.method as string ?? "xrd";
    	this.state.neutronCode = params.neutronCode as string ?? "Thermal";
    	this.state.neutronWavelength = params.neutronWavelength as number ?? 0.15400;
	}

	loadStatus(params: CtrlParams): void {
		this.initializeState(params);
	}

	/**
	 * Create and pack the data for the chart viewer
	 *
	 * @returns Data to be sent to the chart viewer
	 */
	private createDataForChart(): CtrlParams {

		// Normalize the peaks
		const len = this.xy.intensity.length;
		const y = [...this.xy.intensity];
		// if(this.state.width > 0) {
		// 	const mult = 0.9394372786996513/this.state.width;
		// 	for(let i=0; i < len; ++i) y[i] *= mult;
		// }

		// Find scale to have them from 0 to 100
		let maxValue = -1;
		for(let i=0; i < len; ++i) {
			if(y[i] > maxValue) maxValue = y[i];
		}
		const scale = 100/maxValue;

		// X axis limits
		const min = this.state.thetaLow;
		const max = this.state.thetaHigh;

		// Scale intensities to 100 and remove peaks below threshold
		const xCleaned: number[] = [];
		const yCleaned: number[] = [];
		const labelCleaned: string[] = [];
		for(let i=0; i < len; ++i) {
			if(this.xy.twoTheta[i] < min || this.xy.twoTheta[i] > max) continue;
			const yy = y[i]*scale;
			if(yy >= this.state.threshold) {
				xCleaned.push(this.xy.twoTheta[i]);
				yCleaned.push(yy);
				labelCleaned.push(this.xy.label[i]);
			}
		}

		// Chart of the line spectra
		this.lineCoordinates = this.state.width > 0 ?
									DiffractionSpectra.smoothPeaks(xCleaned,
													 yCleaned,
													 min,
													 max,
													 this.state.width) :
									DiffractionSpectra.hardPeaks(xCleaned,
												     yCleaned,
												     min,
												     max);

		return {
			labelX: xCleaned,
			labelY: yCleaned,
			labelText: labelCleaned,
			lineX: this.lineCoordinates.x,
			lineY: this.lineCoordinates.y,
			lineSmooth: this.state.width > 0,
			range: [this.state.thetaLow, this.state.thetaHigh],
			width: this.state.width
		};
	}

	/**
	 * Smooth the diffraction peaks using a gaussian
	 *
	 * @param x - Diffraction spectra peak positions
	 * @param y - Diffraction spectra peak intensities (already scaled)
	 * @param min - Theta min value
	 * @param max - Theta max value
	 * @param width - Width of the gaussian to be used to smooth the peaks (FWHM)
	 * @returns Array of points coordinates to be used in the chart
	 */
	private static smoothPeaks(x: number[],
							   y: number[],
							   min: number,
							   max: number,
							   width: number): LineCoordinates {

  		const sigma = width * 0.5;

		const xComputed: number[] = [];
		const yComputed: number[] = [];

		const step = (max+sigma-min+sigma)/2000;
		for(let xx=min-sigma; xx <= max+sigma; xx += step) {
			xComputed.push(xx);
			yComputed.push(0);
		}
		const nPoints = xComputed.length;

		const len = x.length;
		for(let i=0; i < len; ++i) {

			const peakPos = x[i];
			const peakInt = y[i];

			for(let j=0; j < nPoints; ++j) {
				const gaussian = peakInt * Math.exp(-0.5 * ((xComputed[j] - peakPos) / sigma) ** 2);
				yComputed[j] = Math.max(yComputed[j], gaussian);
			}
		}

		// let maxIntensity = 0;
		// for(let j=0; j < nPoints; ++j) {
		// 	if(yComputed[j] > maxIntensity) maxIntensity = yComputed[j];
		// }
		// const scale = 100/maxIntensity;
		// for(let j=0; j < nPoints; ++j) yComputed[j] *= scale;

		const xOut: number[] = [];
		const yOut: number[] = [];
		for(let i=0; i < nPoints; ++i) {
			const xx = xComputed[i];
			if(xx < min || xx > max) continue;
			xOut.push(xComputed[i]);
			yOut.push(yComputed[i]);
		}
		return {x: xOut, y: yOut};
	}

	/**
	 * The computed diffraction peaks without smoothing
	 *
	 * @param twoTheta - Diffraction spectra peak positions
	 * @param intensity - Diffraction spectra peak intensities (already scaled)
	 * @param min - Theta min value
	 * @param max - Theta max value
	 * @returns Array of points coordinates to be used in the chart
	 */
	private static hardPeaks(twoTheta: number[],
							 intensity: number[],
							 min: number,
							 max: number): LineCoordinates {

		const len = intensity.length;
		const x: number[] = [min];
		const y: number[] = [0];
		for(let i=0; i < len; ++i) {
			const mean = twoTheta[i];
			const peak = intensity[i];
			x.push(mean, mean, mean);
			y.push(0, peak, 0);
		}
		x.push(max);
		y.push(0);
		return {x, y};
	}

	// > Channel handlers
	/**
	 * Channel handler for UI initialization
	 *
	 * @returns Parameters to initialize the user interface
	 */
	private channelInit(): CtrlParams {

		return {
			enableComputation: Boolean(this.structure),
			thetaLow: this.state.thetaLow,
			thetaHigh: this.state.thetaHigh,
			width: this.state.width,
			wavelengthCode: this.state.wavelengthCode,
			wavelengthCodes: XRDCalculator.getWavelengthNames(),
			wavelengthNumeric: this.state.wavelengthNumeric,
			threshold: this.state.threshold,
			neutronCodes: NDCalculator.getWavelengthNames(),
			neutronCode: this.state.neutronCode,
			neutronWavelength: this.state.neutronWavelength,
			method: this.state.method,
			xRayLambda: XRDCalculator.getLambda(this.state.wavelengthCode),
			neutronLambda: NDCalculator.getLambda(this.state.neutronCode)
		};
	}

	/**
	 * Channel handler for compute and show diffraction spectra if the window is already open
	 */
	private channelCompute(params: CtrlParams): void {

		const wavelengthCode = params.wavelengthCode as string ?? "CuKa";
		const wavelengthNumeric = params.wavelengthNumeric as number ?? 1.54184;
		const thetaLow = params.thetaLow as number ?? 0;
		const thetaHigh = params.thetaHigh as number ?? 90;
		const threshold = params.threshold as number ?? 3;
		const neutronCode = params.neutronCode as string ?? "Thermal";
		const neutronWavelength = params.neutronWavelength as number ?? 0.15400;
		const method = params.method as string ?? "xrd";

		const recompute = this.state.wavelengthCode !== wavelengthCode ||
						  this.state.wavelengthNumeric !== wavelengthNumeric ||
						  this.state.thetaLow !== thetaLow ||
						  this.state.thetaHigh !== thetaHigh ||
						  this.state.threshold !== threshold ||
						  this.state.neutronCode !== neutronCode ||
						  this.state.neutronWavelength !== neutronWavelength ||
						  this.state.method !== method;

		this.state.wavelengthCode = wavelengthCode;
		this.state.wavelengthNumeric = wavelengthNumeric;
		this.state.thetaLow = thetaLow;
		this.state.thetaHigh = thetaHigh;
		this.state.width = params.width as number ?? 0.1;
		this.state.threshold = threshold;
		this.state.neutronCode = neutronCode;
		this.state.neutronWavelength = neutronWavelength;
		this.state.method = method;

		// Compute spectra if the view window is open
		if(!(this.structure && isSecondaryWindowOpen("/chart"))) return;

		if(recompute) {
			try {
				this.xy = method === "xrd" ?
								this.xrd.getDiffractionSpectra(this.structure,
															this.state.wavelengthCode,
															THETA_MIN,
															THETA_MAX,
															this.state.wavelengthNumeric) :
								this.nd.getDiffractionSpectra(this.structure,
															this.state.neutronCode,
															THETA_MIN,
															THETA_MAX,
															this.state.neutronWavelength);
			}
			catch(error: unknown) {
				sendAlertToClient(`Error in getDiffractionSpectra: ${(error as Error).message}`);
				return;
			}
		}

		// Compute chart data
		const dataToSend = this.createDataForChart();

		// Update window
		sendToSecondaryWindow("/chart", dataToSend);
		this.win?.setTitle(`${this.state.method === "xrd" ? "X-Ray" : "Neutron"} diffraction spectra`);
	}

	/**
	 * Channel handler for compute and show diffraction spectra when the chart window is requested
	 */
	private channelOpen(): void {

		if(!this.structure) return;

		// Compute spectra
		try {
			this.xy = this.state.method === "xrd" ?
							this.xrd.getDiffractionSpectra(this.structure,
														this.state.wavelengthCode,
														THETA_MIN,
														THETA_MAX,
														this.state.wavelengthNumeric) :
							this.nd.getDiffractionSpectra(this.structure,
														this.state.neutronCode,
														THETA_MIN,
														THETA_MAX,
														this.state.neutronWavelength);
		}
		catch(error: unknown) {
			sendAlertToClient(`Error in getDiffractionSpectra: ${(error as Error).message}`);
			return;
		}

		// Compute chart data
		const dataToSend = this.createDataForChart();

		// if already open, update chart, otherwise create the window
		this.win = createOrUpdateSecondaryWindow({
			routerPath: "/chart",
			width: 1150,
			height: 800,
			title: `${this.state.method === "xrd" ? "X-Ray" : "Neutron"} diffraction spectra`,
			data: dataToSend
		});

		if(!this.channelSavePointsOpened) {
			this.channelSavePointsOpened = true;

			ipcMain.on("SYSTEM:save-xrd", () => {

				const file = dialog.showSaveDialogSync({
					title: "Save X-Ray diffraction spectra",
					defaultPath: "diffraction-spectra.dat",
					filters: [
						{name: "Point data", extensions: ["dat"]},
					]
				});
				if(file) {
					try {
						let out = "";
						const len = this.lineCoordinates.x.length;
						for(let i=0; i < len; ++i) {
							out += this.lineCoordinates.x[i].toFixed(4);
							out += ` ${this.lineCoordinates.y[i].toExponential(8)}\n`;
						}
						writeFileSync(file, out, "utf8");
					}
					catch(error: unknown) {
						sendAlertToClient(`Error in save-xrd: ${(error as Error).message}`);
					}
				}
			});
		}

		if(this.channelSavePeaksOpened) return;
		this.channelSavePeaksOpened = true;

		ipcMain.on("SYSTEM:save-peaks", () => {

			const file = dialog.showSaveDialogSync({
				title: "Save X-Ray diffraction peaks",
				defaultPath: "peaks.dat",
				filters: [
					{name: "Peaks data", extensions: ["dat"]},
				]
			});
			if(file) {
				try {
					let out = "";
					const len = this.xy.twoTheta.length;
					for(let i=0; i < len; ++i) {
						out += this.xy.twoTheta[i].toFixed(4);
						out += ` ${this.xy.intensity[i].toExponential(8)}`;
						out += ` "${this.xy.label[i]}"\n`;
					}
					writeFileSync(file, out, "utf8");
				}
				catch(error: unknown) {
					sendAlertToClient(`Error in save-peaks: ${(error as Error).message}`);
				}
			}
		});
	}

	/**
	 * Channel handler for converting wavelength code into number
	 *
	 * @returns Wavelength code
	 */
	private channelLambda(params: CtrlParams): CtrlParams {

		const code = params.code as string;
		if(!code) return {lambda: 0};
		const method = params.method as string;
		if(method === "xrd") return {
			lambda: XRDCalculator.getLambda(code, this.state.wavelengthNumeric)
		};
		if(method === "nd") return {
			lambda: NDCalculator.getLambda(code, this.state.neutronWavelength)
		};
		return {lambda: 0};
	}
}
