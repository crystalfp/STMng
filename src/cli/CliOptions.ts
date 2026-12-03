/**
 * Command line options for the batch (headless) mode.
 *
 * @remarks
 * All the options are declared in the tables below. A table row is the
 * only place to touch when a node gains a new status field: the option
 * is then registered, documented in `--help` and routed to the node
 * without any other change.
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
import {InvalidArgumentError, type Command} from "commander";
import type {CliRenderOptions} from "./CliTypes";

/** Node types (as in `ProjectManager.allNodes`) the command line knows about */
export const NODE_TYPES = {
    reader: "structure-reader",
    symmetry: "compute-symmetries",
    unit: "draw-unit-cell",
    bonds: "compute-bonds",
    polyhedra: "draw-polyhedra",
    slice: "slice-structure",
    draw: "draw-structure",
    viewer: "viewer-3d"
} as const;

/** How the value of a node option is converted before being stored */
type CliValueKind = "boolean" | "number" | "integer" | "string" |
                    "quality" | "log10" | "numberList" | "intList" | "flags";

/** One command line option that ends in a node state field */
interface CliNodeOption {

    /** Long option name (without the leading `--`) */
    flag: string;
    /** Value conversion */
    kind: CliValueKind;
    /** Node type receiving the value */
    nodeType: string;
    /** Node state fields written (one for each value of a list) */
    keys: string[];
    /** Help text */
    description: string;
    /** Accepted values (checked case insensitive) */
    allowed?: readonly string[];
    /** Label written in the help for each of the `keys` (kind `flags` only) */
    labels?: readonly string[];
}

/** Options that change how the image is rendered, not the structure */
interface CliRenderOption {

    /** Long option name (without the leading `--`) */
    flag: string;
    /** Value conversion */
    kind: "boolean" | "number" | "integer" | "string";
    /** Where the value ends */
    target: "render" | "viewer";
    /** Field of `CliRenderOptions` or `CliViewerOptions` */
    key: string;
    /** Help text */
    description: string;
    /** Accepted values (checked case insensitive) */
    allowed?: readonly string[];
}

/** The `drawQuality` names accepted on the command line */
const QUALITY_NAMES = new Map<string, number>([["low", 1], ["medium", 2],
                                                ["good", 3], ["best", 4]]);

// > Command line options that reach a node state
const NODE_OPTIONS: readonly CliNodeOption[] = [

    // Structure reader
    {flag: "atoms_types", kind: "string", nodeType: NODE_TYPES.reader, keys: ["atomsTypes"],
     description: "Atom types to associate, in order, to the atoms of formats without symbols (space separated, quote it. Ex. \"Fe O\")"},
    {flag: "read_hydrogen", kind: "boolean", nodeType: NODE_TYPES.reader, keys: ["readHydrogen"],
     description: "PDB reader: also read the hydrogen atoms"},
    {flag: "use_bohr", kind: "boolean", nodeType: NODE_TYPES.reader, keys: ["useBohr"],
     description: "Gaussian Cube reader: the coordinates are in Bohr (default true)"},
    {flag: "energy_per_atom", kind: "boolean", nodeType: NODE_TYPES.reader, keys: ["energyPerAtom"],
     description: "Auxiliary ENERGY file: the values are per atom and not per structure"},

    // Symmetries
    {flag: "apply_input_symmetries", kind: "boolean", nodeType: NODE_TYPES.symmetry,
     keys: ["applyInputSymmetries"], description: "Apply the symmetries found in the input structure"},
    {flag: "find_symmetries", kind: "boolean", nodeType: NODE_TYPES.symmetry,
     keys: ["enableFindSymmetries"], description: "Search the symmetries of the structure"},
    {flag: "standardize_cell", kind: "boolean", nodeType: NODE_TYPES.symmetry,
     keys: ["standardizeCell"], description: "Standardize the unit cell using the found symmetry"},
    {flag: "standardize_only", kind: "boolean", nodeType: NODE_TYPES.symmetry,
     keys: ["standardizeOnly"], description: "Only standardize the cell, do not change the atoms"},
    {flag: "primitive_cell", kind: "boolean", nodeType: NODE_TYPES.symmetry,
     keys: ["createPrimitiveCell"], description: "Build the primitive cell"},
    {flag: "find_symm_tolerance", kind: "log10", nodeType: NODE_TYPES.symmetry,
     keys: ["symprecDataset"],
     description: "Tolerance (Angstrom) for the symmetry search. Ex. 0.02"},
    {flag: "standardize_tolerance", kind: "log10", nodeType: NODE_TYPES.symmetry,
     keys: ["symprecStandardize"],
     description: "Tolerance (Angstrom) for the cell standardization. Ex. 0.01"},
    {flag: "fill_unit_cell", kind: "boolean", nodeType: NODE_TYPES.symmetry,
     keys: ["fillUnitCell"],
     description: "Complete the unit cell adding the atoms generated by the symmetry"},
    {flag: "fill_tolerance", kind: "log10", nodeType: NODE_TYPES.symmetry,
     keys: ["fillTolerance"],
     description: "Tolerance (Angstrom) for the unit cell filling. Ex. 1e-5"},
    {flag: "point_group", kind: "boolean", nodeType: NODE_TYPES.symmetry,
     keys: ["computePointGroup"], description: "Compute the point group of the structure"},
    {flag: "point_group_position_tolerance", kind: "number", nodeType: NODE_TYPES.symmetry,
     keys: ["positionTolerance"], description: "Point group: position tolerance"},
    {flag: "point_group_eigenvalue_tolerance", kind: "number", nodeType: NODE_TYPES.symmetry,
     keys: ["eigenvalueTolerance"], description: "Point group: eigenvalues tolerance"},
    {flag: "symmetry_display", kind: "string", nodeType: NODE_TYPES.symmetry,
     keys: ["displayMode"], allowed: ["international", "symmop", "table"],
     description: "How the symmetry is written: international, symmop or table"},

    // Unit cell
    {flag: "show_unit_cell", kind: "boolean", nodeType: NODE_TYPES.unit,
     keys: ["showUnitCell"], description: "Draw the unit cell"},
    {flag: "show_supercell", kind: "boolean", nodeType: NODE_TYPES.unit,
     keys: ["showSupercell"], description: "Draw the supercell"},
    {flag: "cell_repetitions", kind: "intList", nodeType: NODE_TYPES.unit,
     keys: ["repetitionsA", "repetitionsB", "repetitionsC"],
     description: "Supercell repetitions along a, b, c. Ex. 2,2,2"},
    {flag: "cell_color", kind: "string", nodeType: NODE_TYPES.unit,
     keys: ["lineColor"], description: "Unit cell colour (#RRGGBB)"},
    {flag: "cell_line_width", kind: "number", nodeType: NODE_TYPES.unit,
     keys: ["lineWidth"], description: "Unit cell line width (0 = as wide as possible)"},
    {flag: "cell_dashed", kind: "boolean", nodeType: NODE_TYPES.unit,
     keys: ["dashedLine"], description: "Draw the unit cell with dashed lines"},
    {flag: "cell_basis_vectors", kind: "boolean", nodeType: NODE_TYPES.unit,
     keys: ["showBasisVectors"], description: "Draw the basis vectors"},
    {flag: "supercell_color", kind: "string", nodeType: NODE_TYPES.unit,
     keys: ["supercellColor"], description: "Supercell colour (#RRGGBB)"},
    {flag: "supercell_dashed", kind: "boolean", nodeType: NODE_TYPES.unit,
     keys: ["dashedSupercell"], description: "Draw the supercell with dashed lines"},
    {flag: "cell_percent", kind: "numberList", nodeType: NODE_TYPES.unit,
     keys: ["percentA", "percentB", "percentC"],
     description: "Shrink the cell by this percentage along a, b, c. Ex. 5,5,5"},
    {flag: "cell_shrink", kind: "boolean", nodeType: NODE_TYPES.unit,
     keys: ["shrink"], description: "Draw a shrunk cell instead of the full one"},

    // Bonds
    {flag: "compute_bonds", kind: "boolean", nodeType: NODE_TYPES.bonds,
     keys: ["enableComputeBonds"], description: "Compute the bonds between atoms"},
    {flag: "min_bond_distance", kind: "number", nodeType: NODE_TYPES.bonds,
     keys: ["minBondingDistance"], description: "Minimum bond length (Angstrom)"},
    {flag: "max_bond_distance", kind: "number", nodeType: NODE_TYPES.bonds,
     keys: ["maxBondingDistance"], description: "Maximum bond length (Angstrom)"},
    {flag: "hbond_distance", kind: "number", nodeType: NODE_TYPES.bonds,
     keys: ["maxHBondingDistance"], description: "Maximum hydrogen bond length (Angstrom)"},
    {flag: "hbond_angle", kind: "number", nodeType: NODE_TYPES.bonds,
     keys: ["maxHValenceAngle"], description: "Maximum hydrogen bond valence angle (degrees)"},
    {flag: "bond_scale", kind: "number", nodeType: NODE_TYPES.bonds,
     keys: ["bondScale"], description: "Multiplier for the sum of the covalent radii"},
    {flag: "bond_per_pair", kind: "boolean", nodeType: NODE_TYPES.bonds,
     keys: ["perPairScale"], description: "Use a specific scale for each pair of atom types"},
    {flag: "bond_enlargement", kind: "string", nodeType: NODE_TYPES.bonds,
     keys: ["enlargementKind"], allowed: ["none", "neighbors", "polyhedra", "connected"],
     description: "Which atoms to add outside the unit cell: none, neighbors, polyhedra or connected"},

    // Polyhedra
    {flag: "polyhedra", kind: "boolean", nodeType: NODE_TYPES.polyhedra,
     keys: ["showPolyhedra"], description: "Draw the coordination polyhedra"},
    {flag: "polyhedra_color", kind: "string", nodeType: NODE_TYPES.polyhedra,
     keys: ["color"], description: "Polyhedra colour, with optional opacity (#RRGGBBAA)"},
    {flag: "polyhedra_selector_kind", kind: "string", nodeType: NODE_TYPES.polyhedra,
     keys: ["labelKind"], allowed: ["symbol", "label", "index", "chain", "all"],
     description: "How polyhedra_atoms selects the central atoms"},
    {flag: "polyhedra_atoms", kind: "string", nodeType: NODE_TYPES.polyhedra,
     keys: ["atomsSelector"], description: "Selector for the polyhedra central atoms (empty = all)"},
    {flag: "polyhedra_color_by_center", kind: "boolean", nodeType: NODE_TYPES.polyhedra,
     keys: ["colorByCenterAtom"], description: "Colour each polyhedron as its central atom"},
    {flag: "polyhedra_opacity", kind: "number", nodeType: NODE_TYPES.polyhedra,
     keys: ["opacityByCenterAtom"], description: "Polyhedra opacity (0 = transparent, 1 = opaque)"},
    {flag: "polyhedra_constrain", kind: "string", nodeType: NODE_TYPES.polyhedra,
     keys: ["constrainVertices"], allowed: ["any", "exact", "min"],
     description: "Polyhedra vertices constraint: any, exact or min"},
    {flag: "polyhedra_vertices", kind: "integer", nodeType: NODE_TYPES.polyhedra,
     keys: ["countVertices"], description: "Number of vertices for the exact and min constraints"},

    // Slicer
    {flag: "slice", kind: "boolean", nodeType: NODE_TYPES.slice,
     keys: ["enableSlicer"], description: "Slice the structure"},
    {flag: "slice_inside", kind: "boolean", nodeType: NODE_TYPES.slice,
     keys: ["sliceInside"], description: "Keep the inside instead of the outside of the slice"},
    {flag: "slice_mode", kind: "string", nodeType: NODE_TYPES.slice,
     keys: ["mode"], allowed: ["plane", "miller", "sphere", "slab", "direct", "bonded"],
     description: "Slicing mode: plane, miller, sphere, slab, direct or bonded"},
    {flag: "slice_parallel", kind: "flags", nodeType: NODE_TYPES.slice,
     keys: ["parallelA", "parallelB", "parallelC"], labels: ["a", "b", "c"],
     description: "Axes the cutting plane is perpendicular to. Ex. c (or a,c)"},
    {flag: "slice_percent", kind: "numberList", nodeType: NODE_TYPES.slice,
     keys: ["percentA", "percentB", "percentC"],
     description: "Plane position along a, b, c in percent. Ex. 50,50,50"},
    {flag: "slice_miller", kind: "intList", nodeType: NODE_TYPES.slice,
     keys: ["millerH", "millerK", "millerL"], description: "Miller indices h,k,l. Ex. 1,1,1"},
    {flag: "slice_offset", kind: "number", nodeType: NODE_TYPES.slice,
     keys: ["millerPlaneOffset"], description: "Offset of the Miller plane"},
    {flag: "slice_selector_kind", kind: "string", nodeType: NODE_TYPES.slice,
     keys: ["selectorKind"], allowed: ["symbol", "label", "index", "chain", "all"],
     description: "How slice_atoms selects the atoms"},
    {flag: "slice_atoms", kind: "string", nodeType: NODE_TYPES.slice,
     keys: ["atomsSelector"], description: "Selector for the atoms the slicer works on (empty = all)"},
    {flag: "slice_sphere_radius", kind: "number", nodeType: NODE_TYPES.slice,
     keys: ["sphereRadius"], description: "Radius of the spherical slice"},
    {flag: "slice_thickness", kind: "number", nodeType: NODE_TYPES.slice,
     keys: ["thickness"], description: "Thickness of the sliced slab"},
    {flag: "slice_color", kind: "string", nodeType: NODE_TYPES.slice,
     keys: ["geometryColor"], description: "Colour of the slicing geometry (#RRGGBBAA)"},

    // Structure rendering
    {flag: "draw_kind", kind: "string", nodeType: NODE_TYPES.draw, keys: ["drawKind"],
     allowed: ["ball-and-stick", "van-der-waals", "licorice", "lines"],
     description: "Rendering style: ball-and-stick, van-der-waals, licorice or lines"},
    {flag: "draw_quality", kind: "quality", nodeType: NODE_TYPES.draw, keys: ["drawQuality"],
     allowed: ["low", "medium", "good", "best", "1", "2", "3", "4"],
     description: "Sphere and cylinder subdivisions: low, medium, good, best (or 1-4)"},
    {flag: "roughness", kind: "number", nodeType: NODE_TYPES.draw,
     keys: ["drawRoughness"], description: "Surface roughness (0-1)"},
    {flag: "metalness", kind: "number", nodeType: NODE_TYPES.draw,
     keys: ["drawMetalness"], description: "Surface metalness (0-1)"},
    {flag: "label_kind", kind: "string", nodeType: NODE_TYPES.draw, keys: ["labelKind"],
     allowed: ["symbol", "label", "index"], description: "Atom labels: symbol, label or index"},
    {flag: "show_atoms", kind: "boolean", nodeType: NODE_TYPES.draw,
     keys: ["showAtoms"], description: "Draw the atoms"},
    {flag: "show_bonds", kind: "boolean", nodeType: NODE_TYPES.draw,
     keys: ["showBonds"], description: "Draw the bonds"},
    {flag: "show_labels", kind: "boolean", nodeType: NODE_TYPES.draw,
     keys: ["showLabels"], description: "Draw the atom labels"},
    {flag: "shaded_bonds", kind: "boolean", nodeType: NODE_TYPES.draw,
     keys: ["shadedBonds"], description: "Smoothly shade the bonds between the two atom colours"},
    {flag: "bond_strengths", kind: "boolean", nodeType: NODE_TYPES.draw,
     keys: ["showBondsStrengths"], description: "Show the bond strength as the bond radius"},
    {flag: "atom_coloring", kind: "string", nodeType: NODE_TYPES.draw,
     keys: ["atomColoring"], allowed: ["type", "mono", "bonds"],
     description: "Atom colouring: by type, monochrome or by number of bonds"},
    {flag: "mono_color", kind: "string", nodeType: NODE_TYPES.draw,
     keys: ["monochromeColor"], description: "Colour used by the monochrome atom colouring"},
    {flag: "bond_radius", kind: "number", nodeType: NODE_TYPES.draw,
     keys: ["bondsRadiusMultiplier"], description: "Multiplier for the bond radius"},
    {flag: "sphere_radius", kind: "number", nodeType: NODE_TYPES.draw,
     keys: ["spheresRadiusMultiplier"], description: "Multiplier for the sphere radius"},
    {flag: "legend", kind: "boolean", nodeType: NODE_TYPES.draw,
     keys: ["legend"], description: "Show the number of bonds legend (GUI only)"}
];

// > Command line options that change the image, not the structure
const RENDER_OPTIONS: readonly CliRenderOption[] = [

    {flag: "camera", kind: "string", target: "render", key: "cameraType",
     allowed: ["orthographic", "perspective"], description: "Camera type: orthographic or perspective"},
    {flag: "view", kind: "string", target: "render", key: "view",
     allowed: ["x", "y", "z", "a", "b", "c",
               "+x", "-x", "+y", "-y", "+z", "-z", "+a", "-a", "+b", "-b", "+c", "-c"],
     description: "Look along an axis (x, y, z) or a cell side (a, b, c). " +
                  "Use --view=-x for the negative directions"},
    {flag: "zoom", kind: "number", target: "render", key: "zoom",
     description: "Magnification of the structure inside the frame (1 = fit)"},
    {flag: "margin", kind: "number", target: "render", key: "margin",
     description: "Fraction of empty space around the structure (1.05 = 5%)"},
    {flag: "fov", kind: "number", target: "render", key: "fov",
     description: "Vertical field of view of the perspective camera (degrees)"},
    {flag: "background", kind: "string", target: "viewer", key: "background",
     description: "Background colour (used only with --transparent false)"},
    {flag: "depth_cueing", kind: "boolean", target: "viewer", key: "depthCueing",
     description: "Fade the far atoms into the background"},
    {flag: "depth_near", kind: "number", target: "viewer", key: "depthNear",
     description: "Depth cueing start distance"},
    {flag: "depth_far", kind: "number", target: "viewer", key: "depthFar",
     description: "Depth cueing end distance"},
    {flag: "ambient_color", kind: "string", target: "viewer", key: "ambientColor",
     description: "Ambient light colour (#RRGGBB)"},
    {flag: "ambient_intensity", kind: "number", target: "viewer", key: "ambientIntensity",
     description: "Ambient light intensity"},
    {flag: "light_intensity", kind: "number", target: "viewer", key: "directionalIntensity",
     description: "Intensity of the three directional lights"}
];

// > Config assembled from the command line
/** A value that a node state field can hold when set from the command line */
export type CliStatusValue = string | number | boolean;

/** Everything the batch mode needs to run */
export interface CliConfig {

    /** Where the image is written */
    outputFile: string;
    /** Base project file (empty for the built-in batch project) */
    baseProject: string;
    /** Write the effective project to this file */
    keepProject: string;
    /** Show the window instead of keeping it invisible */
    showWindow: boolean;
    /** Print progress information */
    verbose: boolean;
    /** Maximum time (milliseconds) allowed to the whole run */
    timeoutMs: number;

    /** Node states from the command line, keyed by node type */
    statusByType: Record<string, Record<string, CliStatusValue>>;

    /** Options to be sent to the client process */
    render: CliRenderOptions;
}

/**
 * Convert a boolean value written on the command line
 *
 * @param value - The value from the command line
 * @param flag - Option name (for error messages)
 * @returns The boolean value
 * @throws InvalidArgumentError.
 * If the value is not a boolean
 */
const toBoolean = (value: unknown, flag: string): boolean => {

    if(value === undefined) return false;
    if(typeof value === "boolean") return value;
    if(typeof value === "number") return value !== 0;

    const text = String(value).trim().toLowerCase();
    if(["true", "yes", "on", "1"].includes(text)) return true;
    if(["false", "no", "off", "0"].includes(text)) return false;
    throw new InvalidArgumentError(`option "--${flag}" expects true or false, not "${text}"`);
};

/**
 * Convert a list of numbers written on the command line
 *
 * @param value - The value from the command line
 * @param flag - Option name (for error messages)
 * @param isInteger - Parse integers instead of floating point numbers
 * @returns The list of numbers
 * @throws InvalidArgumentError.
 * If a value is not a number
 */
const toNumberList = (value: unknown, flag: string, isInteger: boolean): number[] => {

    if(value === undefined) return [];
    const items = Array.isArray(value) ? value as unknown[] : String(value).split(",");
    const out: number[] = [];
    for(const item of items) {
        const text = String(item).trim();
        if(text === "") continue;
        const num = isInteger ? Number.parseInt(text, 10) : Number.parseFloat(text);
        if(!Number.isFinite(num)) {
            throw new InvalidArgumentError(`option "--${flag}": "${text}" is not a number`);
        }
        out.push(num);
    }
    return out;
};

/**
 * Check a value against the allowed ones
 *
 * @param value - The value from the command line
 * @param allowed - The allowed values
 * @param flag - Option name (for error messages)
 * @returns The value converted to lower case
 * @throws InvalidArgumentError.
 * If the value is not allowed
 */
const checkAllowed = (value: string, allowed: readonly string[] | undefined, flag: string): string => {

    const text = value.trim().toLowerCase();
    if(allowed && !allowed.includes(text)) {
        throw new InvalidArgumentError(`option "--${flag}": "${value}" is not one of ${allowed.join(", ")}`);
    }
    return text;
};

/**
 * Validate a floating point number from the command line
 *
 * @param value - The value from the command line
 * @param flag - Option name (for error messages)
 * @returns The number
 * @throws InvalidArgumentError.
 * If the value is not a number
 */
const parseNumber = (value: string, flag: string): number => {

    if(value === undefined || value === "") return Number.NaN;
    const num = Number.parseFloat(value);
    if(!Number.isFinite(num)) {
        throw new InvalidArgumentError(`option "--${flag}": "${value}" is not a number`);
    }
    return num;
};

/**
 * Validate an integer from the command line
 *
 * @param value - The value from the command line
 * @param flag - Option name (for error messages)
 * @returns The integer
 * @throws InvalidArgumentError.
 * If the value is not an integer
 */
const parseInt10 = (value: string, flag: string): number => {

    const num = Number.parseInt(value, 10);
    if(!Number.isFinite(num)) {
        throw new InvalidArgumentError(`option "--${flag}": "${value}" is not an integer`);
    }
    return num;
};

/**
 * Validate a positive number (tolerance) to be converted in exponent of ten
 *
 * @param value - The value from the command line
 * @param flag - Option name (for error messages)
 * @returns The base 10 logarithm of the value
 * @throws InvalidArgumentError.
 * If the value is not a positive number
 */
const parseLog10 = (value: string, flag: string): number => {

    const num = Number.parseFloat(value);
    if(!Number.isFinite(num) || num <= 0) {
        throw new InvalidArgumentError(`option "--${flag}": "${value}" is not a positive number`);
    }
    return Math.log10(num);
};

/**
 * Parse a list of axis names into three booleans
 *
 * @param value - The value from the command line
 * @param flag - Option name (for error messages)
 * @param labels - Names assigned to the three values
 * @returns Three booleans with the requested axes set
 * @throws InvalidArgumentError.
 * If an unknown axis name is used
 */
const parseAxes = (value: unknown, flag: string, labels: readonly string[]): boolean[] => {

    const out = [false, false, false];
    if(value === undefined || value === false) return out;
    const items = String(value).split(",");
    for(const item of items) {
        const text = item.trim().toLowerCase();
        if(text === "" || text === "none") continue;
        const idx = labels.indexOf(text);
        if(idx < 0) {
            throw new InvalidArgumentError(`option "--${flag}": "${text}" is not one of ${labels.join(", ")}`);
        }
        out[idx] = true;
    }
    return out;
};

/**
 * Build a parser for a floating point option
 *
 * @param flag - Option name (for error messages)
 * @returns The parser function
 */
const numberParser = (flag: string) => (value: string): number => parseNumber(value, flag);

/**
 * Build a parser for an integer option
 *
 * @param flag - Option name (for error messages)
 * @returns The parser function
 */
const integerParser = (flag: string) => (value: string): number => parseInt10(value, flag);

/**
 * Build the argument description of a node option
 *
 * @param kind - Kind of the option
 * @returns The argument part of the option name
 */
const argumentOf = (kind: CliValueKind): string => {

    switch(kind) {
        case "boolean": return "[value]";
        case "string": case "quality": return "<value>";
        case "numberList": case "intList": case "flags": return "<list>";
        default: return "<value>";
    }
};

/**
 * Add the batch mode options to the command line parser
 *
 * @param program - The command line parser
 */
export const addCliOptions = (program: Command): void => {

    program
        .option("--output_file <file>", "batch mode: read, render and save this file (.png image, .webm/.mp4/.mkv rotating movie), then exit")
        .option("--input_file <file>", "batch mode: structure file to be read")
        .option("--aux_file <file>", "batch mode: auxiliary file (XDATCAR, energies, ...)")
        .option("--reader <format>", "batch mode: format of the file to be read (POSCAR, CIF, XYZ, ...)")
        .option("--list_nodes", "batch mode: print the node types and state fields usable with --node_option")
        .option("--project <file>", "batch mode: use this .stm project instead of the built-in one")
        .option("--keep_project <file>", "batch mode: write the effective project to this .stm file")
        .option("--step <n>", "batch mode: step (frame) of a trajectory to be displayed",
                integerParser("step"), 1)
        .option("--width <pixels>", "batch mode: width of the output image in pixels",
                integerParser("width"), 1200)
        .option("--height <pixels>", "batch mode: height of the output image in pixels",
                integerParser("height"), 900)
        .option("--wait_ms <milliseconds>", "batch mode: extra time before the snapshot, in milliseconds",
                integerParser("wait_ms"), 300)
        .option("--frames <n>", "movie: number of frames of the rotating structure",
                integerParser("frames"), 120)
        .option("--fps <n>", "movie: frames per second", integerParser("fps"), 25)
        .option("--rotation <degrees>", "movie: total rotation angle in degrees, 360 = one full turn",
                numberParser("rotation"), 360)
        .option("--orbit_axis <axis>", "movie: axis the camera turns around: x, y, z, a, b, c or up (default up)")
        .option("--pingpong [value]", "movie: turn forth and back, for a seamless loop")
        .option("--timeout <milliseconds>", "batch mode: maximum time for the whole run, in milliseconds",
                integerParser("timeout"), 180_000)
        .option("--transparent [value]", "batch mode: render a transparent background (default true)")
        .option("--antialiasing [value]", "batch mode: smooth the image borders (default true)")
        .option("--show_window [value]", "batch mode: show the window instead of keeping it invisible")
        .option("--node_option <type.field=value>",
                "batch mode: set any node state field (repeatable). Ex. draw.legend=true",
                (value: string, previous: string[] = []): string[] => [...previous, value], []);

    for(const entry of NODE_OPTIONS) {
        const option = program.createOption(`--${entry.flag} ${argumentOf(entry.kind)}`,
                                             entry.description);
        if(entry.kind === "number") option.argParser(numberParser(entry.flag));
        else if(entry.kind === "integer") option.argParser(integerParser(entry.flag));
        program.addOption(option);
    }
    for(const entry of RENDER_OPTIONS) {
        const option = program.createOption(`--${entry.flag} ${argumentOf(entry.kind)}`,
                                             entry.description);
        if(entry.kind === "number") option.argParser(numberParser(entry.flag));
        else if(entry.kind === "integer") option.argParser(integerParser(entry.flag));
        program.addOption(option);
    }
};

/**
 * Tell if the command line asks for the batch mode
 *
 * @param opts - Parsed command line options
 * @returns True if the batch mode has been requested
 */
export const isCliCommand = (opts: Record<string, unknown>): boolean =>
    typeof opts.output_file === "string" && opts.output_file !== "";

/**
 * Build the configuration of the batch run from the parsed command line
 *
 * @param opts - Parsed command line options
 * @returns The batch mode configuration
 * @throws Error.
 * If a required option is missing or inconsistent
 */
export const buildCliConfig = (opts: Record<string, unknown>): CliConfig => {

    const flag = (name: string): unknown => opts[name];

    // > Files
    const outputFile = String(flag("output_file") ?? "");
    const inputFile = String(flag("input_file") ?? "");
    const format = String(flag("reader") ?? "").trim();
    const auxFile = String(flag("aux_file") ?? "");

    if(!outputFile) throw Error("missing --output_file");
    if(!inputFile) throw Error("missing --input_file");
    if(!format) throw Error("missing --reader");

    const extension = outputFile.slice(outputFile.lastIndexOf(".") + 1).toLowerCase();
    const movieExtensions = ["webm", "mp4", "mkv"];
    const isMovie = movieExtensions.includes(extension);
    if(extension !== "png" && !isMovie) {
        throw Error(`"--output_file ${outputFile}": supported extensions are .png, .webm, .mp4 and .mkv`);
    }

    // > Node states
    const statusByType: Record<string, Record<string, CliStatusValue>> = {};
    const statusOf = (nodeType: string): Record<string, CliStatusValue> => {
        statusByType[nodeType] ??= {};
        return statusByType[nodeType];
    };

    for(const entry of NODE_OPTIONS) {

        const value = flag(entry.flag);
        if(value === undefined) continue;

        const target = statusOf(entry.nodeType);
        switch(entry.kind) {
            case "boolean":
                target[entry.keys[0]] = toBoolean(value, entry.flag);
                break;
            case "number":
                target[entry.keys[0]] = parseNumber(String(value), entry.flag);
                break;
            case "integer":
                target[entry.keys[0]] = parseInt10(String(value), entry.flag);
                break;
            case "log10":
                target[entry.keys[0]] = parseLog10(String(value), entry.flag);
                break;
            case "string":
                target[entry.keys[0]] = checkAllowed(String(value), entry.allowed, entry.flag);
                break;
            case "quality": {
                const text = checkAllowed(String(value), entry.allowed, entry.flag);
                target[entry.keys[0]] = QUALITY_NAMES.get(text) ?? Number.parseInt(text, 10);
                break;
            }
            case "numberList": case "intList": {
                const list = toNumberList(value, entry.flag, entry.kind === "intList");
                if(list.length !== entry.keys.length) {
                    throw Error(`option "--${entry.flag}" expects ${entry.keys.length} comma separated values`);
                }
                for(let i=0; i < entry.keys.length; ++i) target[entry.keys[i]] = list[i];
                break;
            }
            case "flags": {
                const list = parseAxes(value, entry.flag, entry.labels ?? ["a", "b", "c"]);
                for(let i=0; i < entry.keys.length; ++i) target[entry.keys[i]] = list[i];
                break;
            }
        }
    }

    // The reader node state must agree with the file that will be read
    const readerStatus = statusOf(NODE_TYPES.reader);
    readerStatus.format = format;

    // Batch mode default: no atom labels. They are rendered in white and
    // would be invisible on the transparent background used by default.
    const drawStatus = statusOf(NODE_TYPES.draw);
    drawStatus.showLabels ??= false;

    // > Render options
    const render: CliRenderOptions = {
        inputFile,
        auxFile,
        format,
        step: Math.max(1, Number(flag("step") ?? 1)),
        atomsTypes: String(readerStatus.atomsTypes ?? ""),
        useBohr: readerStatus.useBohr === undefined ? true : Boolean(readerStatus.useBohr),
        readHydrogen: readerStatus.readHydrogen === undefined ? false : Boolean(readerStatus.readHydrogen),
        width: Math.max(1, Number(flag("width") ?? 1200)),
        height: Math.max(1, Number(flag("height") ?? 900)),
        transparent: flag("transparent") === undefined ? true : toBoolean(flag("transparent"), "transparent"),
        antialiasing: flag("antialiasing") === undefined ? true : toBoolean(flag("antialiasing"), "antialiasing"),
        waitMs: Math.max(0, Number(flag("wait_ms") ?? 300)),
        cameraType: "orthographic",
        fov: 30,
        view: "",
        zoom: 1,
        margin: 1.05,
        viewer: {},
        projectFile: String(flag("project") ?? "")
    };

    // > Rotating-structure movie
    if(isMovie) {

        const axis = String(flag("orbit_axis") ?? "up").trim().toLowerCase();
        if(!["x", "y", "z", "a", "b", "c", "up"].includes(axis)) {
            throw Error(`option "--orbit_axis": "${axis}" is not one of x, y, z, a, b, c, up`);
        }
        render.movie = {
            extension,
            frames: Math.max(2, Number(flag("frames") ?? 120)),
            fps: Math.max(1, Number(flag("fps") ?? 25)),
            rotation: Number(flag("rotation") ?? 360),
            axis,
            pingpong: toBoolean(flag("pingpong"), "pingpong")
        };
    }

    for(const entry of RENDER_OPTIONS) {

        const value = flag(entry.flag);
        if(value === undefined) continue;

        if(entry.target === "render") {
            switch(entry.kind) {
                case "boolean":
                    (render as unknown as Record<string, unknown>)[entry.key] = toBoolean(value, entry.flag);
                    break;
                case "number":
                    (render as unknown as Record<string, unknown>)[entry.key] = parseNumber(String(value), entry.flag);
                    break;
                case "integer":
                    (render as unknown as Record<string, unknown>)[entry.key] = parseInt10(String(value), entry.flag);
                    break;
                case "string":
                    (render as unknown as Record<string, unknown>)[entry.key] =
                        checkAllowed(String(value).trim(), entry.allowed, entry.flag);
                    break;
            }
        }
        else {
            const viewer = render.viewer as Record<string, unknown>;
            switch(entry.kind) {
                case "boolean": viewer[entry.key] = toBoolean(value, entry.flag); break;
                case "number": viewer[entry.key] = parseNumber(String(value), entry.flag); break;
                case "integer": viewer[entry.key] = parseInt10(String(value), entry.flag); break;
                case "string": viewer[entry.key] = String(value); break;
            }
        }
    }

    // > Extra node state fields
    for(const item of asStringList(flag("node_option"))) {

        const equal = item.indexOf("=");
        const dot = item.indexOf(".");
        if(dot < 0 || equal < dot) throw Error(`invalid --node_option "${item}": expected <type>.<field>=<value>`);

        const nodeType = item.slice(0, dot).trim();
        const field = item.slice(dot+1, equal).trim();
        const raw = item.slice(equal+1).trim();
        if(!nodeType || !field) throw Error(`invalid --node_option "${item}": expected <type>.<field>=<value>`);

        statusOf(nodeType)[field] = parseRawValue(raw) as CliStatusValue;
    }

    return {
        outputFile,
        baseProject: String(flag("project") ?? ""),
        keepProject: String(flag("keep_project") ?? ""),
        showWindow: toBoolean(flag("show_window"), "show_window"),
        verbose: toBoolean(flag("verbose"), "verbose"),
        timeoutMs: Math.max(1000, Number(flag("timeout") ?? 180000)),
        statusByType,
        render
    };
};

/**
 * Convert a value written on the command line in the most natural type
 *
 * @param raw - The value as written by the user
 * @returns The converted value
 */
const parseRawValue = (raw: string): unknown => {

    if(raw === "") return "";
    const lower = raw.toLowerCase();
    if(["true", "yes", "on"].includes(lower)) return true;
    if(["false", "no", "off"].includes(lower)) return false;
    if(lower.startsWith("[") || lower.startsWith("{")) {
        try {
            return JSON.parse(raw) as unknown;
        }
        catch {
            return raw;
        }
    }
    const num = Number(raw);
    if(raw !== "" && Number.isFinite(num)) return num;
    return raw;
};

/**
 * Convert a command line value that can be repeated into a list of strings
 *
 * @param value - The value from the command line
 * @returns The list of strings
 */
const asStringList = (value: unknown): string[] => {

    if(value === undefined) return [];
    if(Array.isArray(value)) return (value as unknown[]).map((item) => String(item));
    return [String(value)];
};

/**
 * Build the list of node types and state fields usable with --node_option
 *
 * @returns The text to be printed
 */
export const nodeHelp = (): string => {

    const byType = new Map<string, CliNodeOption[]>();
    for(const entry of NODE_OPTIONS) {
        const list = byType.get(entry.nodeType) ?? [];
        list.push(entry);
        byType.set(entry.nodeType, list);
    }

    let out = "Node types and state fields usable with --node_option <type>.<field>=<value>\n\n";
    for(const [nodeType, entries] of byType) {

        out += `${nodeType}\n`;
        for(const entry of entries) {
            out += `  ${entry.flag.padEnd(32)} ${entry.keys.join(", ")}\n`;
        }
        out += "\n";
    }

    out += "Any other field accepted by the node loadStatus() can be set with --node_option.\n";
    return out;
};