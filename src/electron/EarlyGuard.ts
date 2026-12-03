/**
 * First module loaded by the main process.
 * @remarks
 * The native addon is required while the other modules are being imported, so a
 * failure there (missing dll, blocked file, unsupported CPU) happens before any
 * application code runs. In batch mode such a failure must end in a message and
 * an exit code: the Electron dialog blocks the script forever and the console
 * stays empty.
 *
 * This module only handles the batch case; the GUI keeps the default behaviour.
 */
import {app} from "electron";

/** Batch mode is requested by the presence of the output file */
const batchMode = process.argv.some((arg): boolean => arg === "--output_file"
                                                       || arg.startsWith("--output_file="));

/**
 * Report a fatal error of the batch mode and leave
 *
 * @param error - What was thrown
 */
const fail = (error: {message?: string; stack?: string} | undefined): void => {

    const message = error?.message ?? String(error);
    process.stderr.write(`STMng: ${message}\n`);

    try { app.exit(1); }
    catch { process.exit(1); }
};

if(batchMode) {

    // A start marker: if the run dies while the modules are being loaded (the
    // native addon, a missing library) nothing else is printed, so this line
    // tells the difference between "crashed at start-up" and "crashed later"
    const verbose = process.argv.includes("-v") || process.argv.includes("--verbose");
    if(verbose) {
        process.stderr.write(`STMng: start ${process.execPath}, cwd "${process.cwd()}", ` +
                             `temp "${process.env.TEMP ?? ""}"\n`);
    }

    process.on("uncaughtException", (error): void => fail(error));

    process.on("unhandledRejection", (reason): void => {
        fail(reason instanceof Error ? reason : {message: String(reason)});
    });
}
