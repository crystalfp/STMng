/**
 * Main process side of the batch (command line) mode.
 *
 * @remarks
 * It loads the project, opens an invisible window on the `#/cli` route
 * and waits for the client to send back the rendered image.
 * When the image is written the process terminates with exit code 0,
 * on any error with exit code 1.
 *
 * @packageDocumentation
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
import {app, ipcMain, BrowserWindow} from "electron";
import {mkdtempSync, rmSync, writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import log from "electron-log";
import {pm} from "../electron/modules/ProjectManager";
import {toClientSetup} from "../electron/modules/ToClient";
import type {CliConfig} from "./CliOptions";
import type {CliRenderOptions, CliSaveResult} from "./CliTypes";
import {buildCliProject, graphDescription, removeCliProject, writeCliProject} from "./CliProject";

/** Route of the batch mode client */
export const CLI_ROUTE = "/cli";

/** Directory containing the built main process code */
const modulePath = (globalThis as unknown as {modulePath: string}).modulePath;
const mainSourceDirectory = path.dirname(fileURLToPath(modulePath));
const DIST = path.join(mainSourceDirectory, "..", "dist");

/** The window hosting the offscreen render */
let cliWindow: BrowserWindow | undefined;

/** True when the process is terminating */
let terminating = false;

/** Private directory used by Chromium during the batch run */
let cliUserData = "";

/**
 * Give the batch run its own Chromium cache directory.
 *
 * @remarks
 * A batch run started while the GUI is open would otherwise share (and
 * corrupt) the same cache. Must be called before the application is ready.
 *
 * The directory is a fresh temporary one. When the system temporary directory
 * is not writable (redirected profile, antivirus, restricted token) the fallback
 * is a hidden directory next to the output file: the run is about to write
 * there anyway, so that place is writable by definition. Without any writable
 * directory Chromium cannot start at all, therefore the failure is reported
 * instead of being silently ignored.
 *
 * @param outputFile - File the batch run is going to write
 * @returns The directory in use (empty when a shared one is used)
 */
export const prepareCliSession = (outputFile: string): string => {

    const reasons: string[] = [];
    const candidates = [os.tmpdir(), path.dirname(path.resolve(outputFile))];

    for(const base of candidates) {
        try {
            cliUserData = mkdtempSync(path.join(base, "stmng-batch-"));
            app.setPath("userData", cliUserData);

            // Chromium also uses the system temporary directory: when it is the
            // unusable one, point it to the directory that just proved writable
            if(path.resolve(base) !== path.resolve(os.tmpdir())) app.setPath("temp", base);

            app.commandLine.appendSwitch("disable-http-cache");
            app.commandLine.appendSwitch("disable-gpu-shader-disk-cache");

            // Headless machines (servers, containers, Slurm nodes) have no GL
            // driver: let Chromium fall back to the software rasteriser instead
            // of failing with "Error creating WebGL context"
            app.commandLine.appendSwitch("enable-unsafe-swiftshader");

            return cliUserData;
        }
        catch(error) {
            reasons.push(`${base}: ${(error as Error).message}`);
        }
    }

    cliUserData = "";
    throw Error(`no writable directory for the batch session (${reasons.join("; ")})`);
};

/**
 * Remove the private directory used by Chromium during the batch run
 */
const cleanupCliSession = (): void => {

    if(!cliUserData) return;
    try {
        rmSync(cliUserData, {recursive: true, force: true});
    }
    catch {
        // The operating system will clean the temporary directory
    }
    cliUserData = "";
};

/**
 * Write a message where the user can read it
 *
 * @param text - The message
 */
const say = (text: string): void => {

    // stdout is inherited by the caller shell, so redirection works also
    // for a GUI program. electron-log is not used here because its event
    // logger forwards the console output back to the windows.
    try {
        console.log(text);
    }
    catch {
        // No console available: the message is lost
    }
};

/** Last reached step of the batch run, reported when it fails */
let stage = "start-up";

/**
 * Mark the step being executed
 *
 * @param text - Short description of the step
 * @param config - The batch mode configuration
 */
const setStage = (text: string, config: CliConfig): void => {

    stage = text;
    if(config.verbose) say(`[stage] ${text}`);
};

/**
 * Print an error and terminate with a failure
 *
 * @param message - The error message
 */
const fail = (message: string): void => {

    // The environment is added to every failure: a batch run that dies before
    // the client reports anything is almost always a path problem
    const details = ` (stage "${stage}", cwd "${process.cwd()}", ` +
                    `temp "${os.tmpdir()}", session "${cliUserData}")`;

    try {
        console.error(`STMng: ${message}${details}`);
    }
    catch {
        // No console available: the message goes to the log file
    }
    log.error(`${message}${details}`);
    terminate(1);
};

/**
 * Terminate the process with the given exit code
 *
 * @param code - The process exit code
 */
const terminate = (code: number): void => {

    if(terminating) return;
    terminating = true;

    // Give the standard streams the time to be flushed
    setTimeout(() => {

        cliWindow?.destroy();
        cliWindow = undefined;
        ipcMain.removeHandler("CLI:options");
        ipcMain.removeHandler("CLI:save");
        cleanupCliSession();
        app.exit(code);
    }, 100);
};
/**
 * Create the window that renders the structure
 *
 * @param config - The batch mode configuration
 * @returns The created window
 */
const createCliWindow = (config: CliConfig): BrowserWindow => {

    const width = Math.max(320, Math.min(config.render.width, 1920));
    const height = Math.max(240, Math.min(config.render.height, 1080));

    const win = new BrowserWindow({
        webPreferences: {
            preload: path.join(mainSourceDirectory, "preload.js"),
            nodeIntegration: false,
            contextIsolation: true,
            backgroundThrottling: false,
            offscreen: false,
            devTools: config.showWindow
        },
        width,
        height,
        show: false,
        frame: false,
        backgroundColor: "#00000000",
        title: "STMng batch render"
    });

    if(config.showWindow) {
        win.once("ready-to-show", () => {win.show();});
    }
    else {
        // An orthogonal view is unavoidable: a completely hidden window
        // is not composited on some platforms, so use a transparent one.
        win.setOpacity(0);
        win.once("ready-to-show", () => {win.showInactive();});
    }

    win.webContents.on("render-process-gone", (_event, details) => {
        fail(`the rendering process terminated unexpectedly (${details.reason})`);
    });

    win.webContents.on("did-fail-load", (_event, errorCode, errorDescription) => {
        fail(`cannot load the user interface: ${errorDescription} (${errorCode})`);
    });

    return win;
};

/**
 * Run the batch mode: load the project, render the structure and save it
 *
 * @param config - The batch mode configuration
 */
export const runCli = (config: CliConfig): void => {

    // Keep the caller console readable: the application log stays in its file
    log.transports.console.level = config.verbose ? "info" : "error";

    if(config.verbose) {
        say(`Working directory: ${process.cwd()}`);
        say(`Session directory: ${cliUserData || "(shared)"}`);
    }
    setStage("building the project", config);

    // > Prepare the project
    let projectFile = "";
    try {
        const prepared = buildCliProject(config.baseProject, config.statusByType);
        if(config.keepProject) {
            writeFileSync(config.keepProject, prepared.text, "utf8");
            say(`Project written to "${config.keepProject}"`);
        }
        projectFile = writeCliProject(prepared, cliUserData);
        if(config.verbose) {
            say(`Project nodes: ${graphDescription(prepared.project.graph)}`);
        }
    }
    catch(error) {
        fail((error as Error).message);
        return;
    }

    setStage("creating the window", config);

    // > Create the window and connect the nodes to it
    cliWindow = createCliWindow(config);
    toClientSetup(cliWindow.webContents);

    setStage("loading the project", config);

    // > Load the project in the nodes (the window is not yet ready)
    try {
        pm.loadProject(projectFile, true);
    }
    catch(error) {
        fail(`cannot load the project: ${(error as Error).message}`);
        return;
    }
    removeCliProject(projectFile);

    // > Channels used by the client side of the batch mode
    const render: CliRenderOptions = config.render;

    ipcMain.removeHandler("CLI:options");
    ipcMain.handle("CLI:options", (): CliRenderOptions => render);

    ipcMain.removeHandler("CLI:save");
    ipcMain.handle("CLI:save", (_event, params: {dataURI?: string; buffer?: ArrayBuffer}): CliSaveResult => {

        try {
            let content: Uint8Array;

            if(params.buffer) {
                content = new Uint8Array(params.buffer);
                if(content.length === 0) throw Error("the encoded movie is empty");
            }
            else {
                const dataURI = params.dataURI ?? "";
                const comma = dataURI.indexOf(",");
                if(comma < 0) throw Error("invalid image data received");

                content = Uint8Array.fromBase64(dataURI.slice(comma+1));
                if(content.length === 0) throw Error("the rendered image is empty");
            }

            writeFileSync(config.outputFile, content);
            say(config.outputFile);

            terminate(0);
            return {payload: config.outputFile};
        }
        catch(error) {
            return {error: `cannot write "${config.outputFile}": ${(error as Error).message}`};
        }
    });

    ipcMain.removeAllListeners("CLI:failed");
    ipcMain.on("CLI:failed", (_event, params: {message: string}) => {
        fail(params.message);
    });

    ipcMain.removeAllListeners("CLI:log");
    ipcMain.on("CLI:log", (_event, params: {message: string}) => {
        if(config.verbose) say(`[client] ${params.message}`);
    });

    // > Start the client
    setStage("loading the client page", config);
    const url = process.env.VITE_DEV_SERVER_URL ?
                    `${process.env.VITE_DEV_SERVER_URL}#${CLI_ROUTE}` :
                    `file://${DIST}/index.html#${CLI_ROUTE}`;
    cliWindow.loadURL(url).catch((error: Error) => {
        fail(`cannot load "${url}": ${error.message}`);
    });

    // > Time limit for the whole run
    setTimeout(() => {
        fail(`no image produced within ${config.timeoutMs} ms. ` +
             "Use --verbose to see the progress of the client");
    }, config.timeoutMs);
};