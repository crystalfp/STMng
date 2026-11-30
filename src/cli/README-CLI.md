# STMng command line (batch) mode

STMng can render a structure **without opening the interactive window**. The
batch mode reads a structure file, runs it through the same node pipeline used by
the GUI (symmetries, cell, bonds, polyhedra, slicer, structure rendering) and
saves the result as

* a **PNG image** with a transparent background by default, or
* a **movie** (`.webm`, `.mp4`, `.mkv`) of the structure **turning around** an axis.

The extension of `--output_file` selects what is produced. The image is rendered
at exactly the requested pixel size with the device pixel ratio forced to 1, so
the output does not depend on the screen; the movie is rendered frame by frame
from the same offscreen canvas.

```
STMng.exe --reader POSCAR --input_file Fe2O3.vasp ^
          --find_symmetries True --standardize_cell True ^
          --find_symm_tolerance 0.02 --output_file Fe2O3.png

STMng.exe --reader POSCAR --input_file Fe2O3.vasp ^
          --output_file Fe2O3.webm --frames 75 --fps 25
```

Exit code `0` means the file was written; any other value means the run failed
(the reason is printed on the error stream and written to the application log).

---

## 1. Basic usage

| What | Command |
|---|---|
| Minimal call (PNG) | `STMng.exe --reader CIF --input_file structure.cif --output_file pic.png` |
| Minimal call (movie) | `STMng.exe --reader CIF --input_file structure.cif --output_file spin.webm` |
| Custom size | `... --width 2000 --height 1500` |
| Opaque background | `... --transparent false --background "#FFFFFF"` |
| Look down the c axis | `... --view c` |
| Monochrome | `... --show_labels false --atom_coloring mono --mono_color "#336699"` |
| Print all options | `STMng.exe --help` (redirect it on Windows: `STMng.exe --help > help.txt`) |
| Print the node state fields | `STMng.exe --list_nodes` |

The options are written in `snake_case`. Boolean options accept an explicit
value (`--find_symmetries True`, `--find_symmetries false`, `--find_symmetries 0`)
or no value at all, which means `true` (`--show_labels` == `--show_labels true`).
`True`/`true`/`yes`/`on`/`1` and `False`/`false`/`no`/`off`/`0` are all accepted.

### Output formats

| Extension | Result |
|---|---|
| `.png` | still image, `--width` x `--height` pixels, RGBA (alpha channel) |
| `.webm` | movie, VP9 |
| `.mp4` | movie, H.264 (best for PowerPoint/Keynote; falls back to VP9 for odd pixel sizes) |
| `.mkv` | movie, Matroska container |

### Reader names

The value of `--reader` is the same name shown in the GUI format selector:

```
CHGCAR | CIF | DL_POLY HISTORY | Gaussian Cube | LAMMPS | LAMMPStrj | PDB |
POSCAR | POSCAR + CP2K | POSCAR + ENERGY | POSCAR + XDATCAR |
Quantum ESPRESSO | Shel-X | XDATCAR5 | XYZ
```

Names containing a space must be quoted, for example
`--reader "POSCAR + XDATCAR" --aux_file XDATCAR`.

---

## 2. Options

### 2.1 General

| Option | Default | Meaning |
|---|---|---|
| `--output_file <file>` | — | **Required.** Output file: `.png`, `.webm`, `.mp4` or `.mkv`. |
| `--input_file <file>` | — | **Required.** Structure file to be read. |
| `--reader <format>` | — | **Required.** Format name (see above). |
| `--aux_file <file>` | — | Auxiliary file: XDATCAR, energies, CP2K output (formats `POSCAR + ...`). |
| `--width <pixels>` | 1200 | Width of the image (and of every movie frame). |
| `--height <pixels>` | 900 | Height of the image (and of every movie frame). |
| `--transparent [bool]` | true | Transparent background. |
| `--antialiasing [bool]` | true | Smooth the object borders. |
| `--step <n>` | 1 | Frame to be displayed for trajectory formats. |
| `--wait_ms <ms>` | 300 | Extra time before the snapshot (slow machines, big scenes). |
| `--timeout <ms>` | 180000 | Maximum time for the whole run, movie encoding included. |
| `--project <file.stm>` | — | Use this project (node graph + states) instead of the built-in one. |
| `--keep_project <file.stm>` | — | Write the effective project (built-in graph + all command line values) to this file. Useful to reproduce a figure in the GUI. |
| `--node_option <type.field=value>` | — | Set **any** node state field. Repeatable. See section 9. |
| `--list_nodes` | — | Print the node types and the fields usable with `--node_option`. |
| `--show_window [bool]` | false | Show the window instead of keeping it invisible (debugging). |
| `-v, --verbose` | off | Print the progress of the client process. |

### 2.2 Movie (rotating structure)

| Option | Default | Meaning |
|---|---|---|
| `--frames <n>` | 120 | Number of frames. |
| `--fps <n>` | 25 | Frames per second. |
| `--rotation <degrees>` | 360 | Total angle: 360 = one full turn, 180 = half turn, 720 = two turns. |
| `--orbit_axis <axis>` | `up` | Axis the camera turns around. |
| `--pingpong [bool]` | false | Turn forth and back, so the clip loops seamlessly. |

`--orbit_axis` values: `up` (vertical axis of the image: the structure spins
like on a turntable, whatever the view), `x`, `y`, `z` (world axes), `a`, `b`,
`c` (crystal axes).

Duration = `--frames / --fps` seconds. The movie uses the same camera, style and
background options as the image; only the frame loop is added. Cost grows
roughly linearly with `--frames`: 60 frames at 800x600 take a few seconds,
300 frames at 1920x1080 about a minute on a normal laptop GPU.

### 2.3 Structure reader

| Option | Node field | Meaning |
|---|---|---|
| `--atoms_types "<list>"` | `atomsTypes` | Symbols to assign, in order, to formats without them (VASP 4 POSCAR, LAMMPS, ...). Quote the list: `--atoms_types "Fe O"`. |
| `--use_bohr [bool]` | `useBohr` | Gaussian Cube: coordinates are in Bohr (default true). |
| `--read_hydrogen [bool]` | `readHydrogen` | PDB: also read hydrogen atoms. |
| `--energy_per_atom [bool]` | `energyPerAtom` | Auxiliary ENERGY file is per atom, not per structure. |

### 2.4 Symmetries (`compute-symmetries`)

| Option | Node field | Meaning |
|---|---|---|
| `--apply_input_symmetries [bool]` | `applyInputSymmetries` | Apply the symmetry declared in the input file. |
| `--find_symmetries [bool]` | `enableFindSymmetries` | Search the symmetry of the structure. |
| `--standardize_cell [bool]` | `standardizeCell` | Standardize the unit cell. |
| `--standardize_only [bool]` | `standardizeOnly` | Standardize the cell without changing the atoms. |
| `--primitive_cell [bool]` | `createPrimitiveCell` | Build the primitive cell. |
| `--find_symm_tolerance <Å>` | `symprecDataset` | Tolerance of the symmetry search, in Angstrom. Converted to `log10` internally. |
| `--standardize_tolerance <Å>` | `symprecStandardize` | Tolerance of the standardization. |
| `--fill_unit_cell [bool]` | `fillUnitCell` | Complete the cell with the atoms generated by the symmetry. |
| `--fill_tolerance <Å>` | `fillTolerance` | Tolerance of the cell filling (ex. `1e-5`). |
| `--point_group [bool]` | `computePointGroup` | Compute the point group. |
| `--point_group_position_tolerance <Å>` | `positionTolerance` | Point group position tolerance. |
| `--point_group_eigenvalue_tolerance <v>` | `eigenvalueTolerance` | Point group eigenvalue tolerance. |
| `--symmetry_display <mode>` | `displayMode` | `international`, `symmop` or `table` (only affects the GUI display). |

### 2.5 Unit cell (`draw-unit-cell`)

| Option | Node field | Meaning |
|---|---|---|
| `--show_unit_cell [bool]` | `showUnitCell` | Draw the unit cell. |
| `--show_supercell [bool]` | `showSupercell` | Draw the supercell. |
| `--cell_repetitions a,b,c` | `repetitionsA/B/C` | Supercell repetitions, ex. `2,2,2`. |
| `--cell_color "#RRGGBB"` | `lineColor` | Unit cell colour. |
| `--cell_line_width <0-3>` | `lineWidth` | 0 = thin lines, 1-3 = fat lines. |
| `--cell_dashed [bool]` | `dashedLine` | Dashed unit cell. |
| `--cell_basis_vectors [bool]` | `showBasisVectors` | Draw the a, b, c vectors. |
| `--supercell_color "#RRGGBB"` | `supercellColor` | Supercell colour. |
| `--supercell_dashed [bool]` | `dashedSupercell` | Dashed supercell. |
| `--cell_percent a,b,c` | `percentA/B/C` | Shift/shrink the cell by a percentage. |
| `--cell_shrink [bool]` | `shrink` | Draw the shrunk cell only. |

### 2.6 Bonds (`compute-bonds`)

| Option | Node field | Meaning |
|---|---|---|
| `--compute_bonds [bool]` | `enableComputeBonds` | Compute the bonds. |
| `--min_bond_distance <Å>` | `minBondingDistance` | Minimum bond length. |
| `--max_bond_distance <Å>` | `maxBondingDistance` | Maximum bond length. |
| `--hbond_distance <Å>` | `maxHBondingDistance` | Maximum hydrogen bond length. |
| `--hbond_angle <deg>` | `maxHValenceAngle` | Maximum hydrogen bond valence angle. |
| `--bond_scale <factor>` | `bondScale` | Multiplier of the sum of covalent radii. |
| `--bond_per_pair [bool]` | `perPairScale` | Per-pair scale (set the values with `--node_option bonds.perPairData="[...]"`). |
| `--bond_enlargement <kind>` | `enlargementKind` | Atoms added outside the cell: `none`, `neighbors`, `polyhedra`, `connected`. |

### 2.7 Polyhedra (`draw-polyhedra`)

| Option | Node field | Meaning |
|---|---|---|
| `--polyhedra [bool]` | `showPolyhedra` | Draw the coordination polyhedra. |
| `--polyhedra_color "#RRGGBBAA"` | `color` | Colour with optional opacity. |
| `--polyhedra_selector_kind <kind>` | `labelKind` | `symbol`, `label`, `index`, `chain`, `all`. |
| `--polyhedra_atoms "<selector>"` | `atomsSelector` | Central atoms (empty = all). |
| `--polyhedra_color_by_center [bool]` | `colorByCenterAtom` | Colour as the central atom. |
| `--polyhedra_opacity <0-1>` | `opacityByCenterAtom` | Opacity when coloured by center atom. |
| `--polyhedra_constrain <kind>` | `constrainVertices` | `any`, `exact`, `min`. |
| `--polyhedra_vertices <n>` | `countVertices` | Vertex count for `exact` and `min`. |

### 2.8 Slicer (`slice-structure`)

| Option | Node field | Meaning |
|---|---|---|
| `--slice [bool]` | `enableSlicer` | Slice the structure. |
| `--slice_inside [bool]` | `sliceInside` | Keep the inside instead of the outside. |
| `--slice_mode <mode>` | `mode` | `plane`, `miller`, `sphere`, `slab`, `direct`, `bonded`. |
| `--slice_parallel <axes>` | `parallelA/B/C` | Axes perpendicular to the plane, ex. `c` or `a,c`. |
| `--slice_percent a,b,c` | `percentA/B/C` | Plane position in percent. |
| `--slice_miller h,k,l` | `millerH/K/L` | Miller indices. |
| `--slice_offset <v>` | `millerPlaneOffset` | Offset of the Miller plane. |
| `--slice_selector_kind <kind>` | `selectorKind` | How the atoms are selected. |
| `--slice_atoms "<selector>"` | `atomsSelector` | Atoms the slicer works on (empty = all). |
| `--slice_sphere_radius <v>` | `sphereRadius` | Radius of a spherical slice. |
| `--slice_thickness <v>` | `thickness` | Thickness of the sliced slab. |
| `--slice_color "#RRGGBBAA"` | `geometryColor` | Colour of the slicing geometry. |

### 2.9 Structure rendering (`draw-structure`)

| Option | Node field | Meaning |
|---|---|---|
| `--draw_kind <style>` | `drawKind` | `ball-and-stick`, `van-der-waals`, `licorice`, `lines`. |
| `--draw_quality <q>` | `drawQuality` | `low`, `medium`, `good`, `best` (or `1`-`4`). |
| `--roughness <0-1>` | `drawRoughness` | Surface roughness. |
| `--metalness <0-1>` | `drawMetalness` | Surface metalness. |
| `--label_kind <kind>` | `labelKind` | `symbol`, `label`, `index`. |
| `--show_atoms [bool]` | `showAtoms` | Draw the atoms. |
| `--show_bonds [bool]` | `showBonds` | Draw the bonds. |
| `--show_labels [bool]` | `showLabels` | Draw the labels. **Default false in batch mode** (the GUI default is true); the labels are white and would be invisible on a transparent background. |
| `--shaded_bonds [bool]` | `shadedBonds` | Smoothly shade the bond colours. |
| `--bond_strengths [bool]` | `showBondsStrengths` | Bond radius proportional to the bond strength. |
| `--atom_coloring <mode>` | `atomColoring` | `type`, `mono`, `bonds`. |
| `--mono_color "#RRGGBB"` | `monochromeColor` | Colour for the monochrome mode. |
| `--bond_radius <factor>` | `bondsRadiusMultiplier` | Bond radius multiplier. |
| `--sphere_radius <factor>` | `spheresRadiusMultiplier` | Sphere radius multiplier. |
| `--legend [bool]` | `legend` | Number-of-bonds legend. GUI only (not rendered in batch mode). |

### 2.10 Camera and image

| Option | Default | Meaning |
|---|---|---|
| `--camera <type>` | orthographic | `orthographic` or `perspective`. |
| `--view <axis>` | (5,3,5) | Look along `x`, `y`, `z` (crystal axes) or `a`, `b`, `c` (cell sides). Negative directions need the `=` form: `--view=-x`. |
| `--zoom <factor>` | 1 | Magnification: 2 = structure twice as large, 0.5 = more margin. |
| `--margin <factor>` | 1.05 | Empty space around the structure (1.10 = 10%). |
| `--fov <degrees>` | 30 | Vertical field of view of the perspective camera. |

The camera is fitted to everything that is drawn (atoms, bonds, cell,
polyhedra), so the structure is never cut by the border. In a movie the fitting
is repeated for every frame: the structure keeps its size while it turns.

### 2.11 Background, lights, depth cueing

| Option | Default | Meaning |
|---|---|---|
| `--background "#RRGGBB"` | `#90CEEC` | Background colour, used only with `--transparent false`. |
| `--ambient_color "#RRGGBB"` | `#FFFFFF` | Ambient light colour. |
| `--ambient_intensity <v>` | 0.5 | Ambient light intensity. |
| `--light_intensity <v>` | 1.5 | Intensity of the three directional lights. |
| `--depth_cueing [bool]` | false | Fade far atoms into the background. |
| `--depth_near <v>` | 10 | Depth cueing start. |
| `--depth_far <v>` | 50 | Depth cueing end. |

---

## 3. Examples: still images

### Basics

```bat
:: minimal call: PNG, transparent, 1200x900
STMng.exe --reader POSCAR --input_file Fe2O3.vasp --output_file Fe2O3.png

:: square, high resolution, best sphere subdivision
STMng.exe --reader POSCAR --input_file Fe2O3.vasp --output_file fig1.png ^
          --width 2400 --height 2400 --draw_quality best

:: 16:9 for a slide, opaque white background
STMng.exe --reader POSCAR --input_file Fe2O3.vasp --output_file slide.png ^
          --width 1920 --height 1080 --transparent false --background "#FFFFFF"

:: dark background with brighter lights
STMng.exe --reader POSCAR --input_file Fe2O3.vasp --output_file dark.png ^
          --transparent false --background "#101010" ^
          --ambient_intensity 0.35 --light_intensity 2.2
```

### Symmetry and cell standardization

```bat
:: find the symmetry and standardize (typical for a relaxed POSCAR)
STMng.exe --reader POSCAR --input_file relax.vasp --output_file std.png ^
          --find_symmetries true --standardize_cell true --find_symm_tolerance 0.02

:: loose tolerance for a noisy DFT geometry
STMng.exe --reader POSCAR --input_file noisy.vasp --output_file std.png ^
          --apply_input_symmetries true --standardize_cell true ^
          --find_symm_tolerance 0.10 --standardize_tolerance 0.05

:: primitive cell instead of the conventional one
STMng.exe --reader POSCAR --input_file Fe2O3.vasp --output_file prim.png ^
          --find_symmetries true --primitive_cell true

:: only the cell changes, the atoms stay where they are
STMng.exe --reader POSCAR --input_file x.vasp --output_file cell.png ^
          --standardize_only true --standardize_tolerance 0.01

:: complete a partially filled cell
STMng.exe --reader POSCAR --input_file half.vasp --output_file full.png ^
          --find_symmetries true --fill_unit_cell true --fill_tolerance 1e-5

:: the same structure from a CIF, standardized
STMng.exe --reader CIF --input_file 9008567.cif --output_file cif.png ^
          --find_symmetries true --standardize_cell true --find_symm_tolerance 0.02
```

### Camera and orientation

```bat
:: look down the c axis (typical top view of a layered structure)
STMng.exe --reader POSCAR --input_file MoS2.vasp --output_file top.png --view c

:: look along -y, the = form is required for negative directions
STMng.exe --reader POSCAR --input_file slab.vasp --output_file side.png --view=-y

:: perspective camera, tighter crop, wider angle
STMng.exe --reader POSCAR --input_file cluster.vasp --output_file persp.png ^
          --camera perspective --fov 45 --zoom 1.2 --margin 1.02

:: zoom out to leave room for annotations
STMng.exe --reader POSCAR --input_file Fe2O3.vasp --output_file roomy.png --zoom 0.8
```

### Style

```bat
:: space filling model
STMng.exe --reader POSCAR --input_file Fe2O3.vasp --output_file vdw.png ^
          --draw_kind van-der-waals

:: sticks only
STMng.exe --reader POSCAR --input_file Fe2O3.vasp --output_file sticks.png ^
          --draw_kind licorice

:: wireframe without atoms
STMng.exe --reader POSCAR --input_file big.vasp --output_file lines.png ^
          --draw_kind lines --show_atoms false

:: fatter atoms, thinner bonds
STMng.exe --reader POSCAR --input_file Fe2O3.vasp --output_file fatted.png ^
          --sphere_radius 1.3 --bond_radius 0.7

:: colours by the number of bonds
STMng.exe --reader POSCAR --input_file alloy.vasp --output_file bonds.png ^
          --atom_coloring bonds --shaded_bonds true

:: white labels need an opaque background
STMng.exe --reader POSCAR --input_file Fe2O3.vasp --output_file labels.png ^
          --show_labels true --label_kind symbol --transparent false

:: indices instead of symbols
STMng.exe --reader POSCAR --input_file defect.vasp --output_file index.png ^
          --show_labels true --label_kind index --transparent false

:: polished metal look
STMng.exe --reader POSCAR --input_file alloy.vasp --output_file metal.png ^
          --metalness 0.8 --roughness 0.25 --draw_quality best

:: fade the back atoms into the background
STMng.exe --reader POSCAR --input_file thick.vasp --output_file depth.png ^
          --depth_cueing true --depth_near 8 --depth_far 40
```

### Bonds

```bat
:: no bonds at all
STMng.exe --reader POSCAR --input_file ions.vasp --output_file nobonds.png --show_bonds false

:: longer bonds allowed (intermetallics, big atoms)
STMng.exe --reader POSCAR --input_file FeGa.vasp --output_file long.png ^
          --max_bond_distance 5.2 --bond_scale 1.25

:: shorter bonds, no hydrogen bonds
STMng.exe --reader POSCAR --input_file hydride.vasp --output_file short.png ^
          --max_bond_distance 3.2 --hbond_distance 2.0 --hbond_angle 25

:: also draw the atoms of the neighbouring cells
STMng.exe --reader POSCAR --input_file slab.vasp --output_file neigh.png ^
          --bond_enlargement neighbors

:: bond radius proportional to the bond strength
STMng.exe --reader POSCAR --input_file alloy.vasp --output_file strength.png ^
          --bond_strengths true
```

### Cell and supercell

```bat
:: hide the cell
STMng.exe --reader POSCAR --input_file mol.vasp --output_file nocell.png --show_unit_cell false

:: 2x2x1 supercell with fat cell edges
STMng.exe --reader POSCAR --input_file slab.vasp --output_file super.png ^
          --cell_repetitions 2,2,1 --show_supercell true --cell_line_width 2

:: dashed orange cell plus the a, b, c vectors
STMng.exe --reader POSCAR --input_file Fe2O3.vasp --output_file axes.png ^
          --cell_dashed true --cell_color "#FF8800" --cell_basis_vectors true

:: shrunk cell, drawn at 90 % of the edges
STMng.exe --reader POSCAR --input_file Fe2O3.vasp --output_file shrunk.png ^
          --cell_percent 90,90,90 --cell_shrink true
```

### Polyhedra

```bat
:: all polyhedra, coloured by the central atom
STMng.exe --reader POSCAR --input_file LiFePO4.vasp --output_file poly.png ^
          --polyhedra true --polyhedra_color_by_center true --polyhedra_opacity 0.7

:: only FeO6 octahedra, fixed colour
STMng.exe --reader POSCAR --input_file LiFePO4.vasp --output_file FeO6.png ^
          --polyhedra true --polyhedra_atoms Fe --polyhedra_selector_kind symbol ^
          --polyhedra_constrain exact --polyhedra_vertices 6 ^
          --polyhedra_color_by_center false --polyhedra_color "#4488FF99"

:: at least 4 vertices, translucent
STMng.exe --reader POSCAR --input_file spinel.vasp --output_file poly4.png ^
          --polyhedra true --polyhedra_constrain min --polyhedra_vertices 4 ^
          --polyhedra_opacity 0.5
```

### Slicer

```bat
:: cut away the front half along c
STMng.exe --reader POSCAR --input_file bulk.vasp --output_file cut.png ^
          --slice true --slice_mode plane --slice_parallel c --slice_percent 50,50,50

:: keep only the atoms inside a 6 A sphere
STMng.exe --reader POSCAR --input_file bulk.vasp --output_file sphere.png ^
          --slice true --slice_mode sphere --slice_sphere_radius 6

:: (111) slab with a thickness
STMng.exe --reader POSCAR --input_file bulk.vasp --output_file slab111.png ^
          --slice true --slice_mode miller --slice_miller 1,1,1 --slice_thickness 8

:: keep the inside instead of the outside
STMng.exe --reader POSCAR --input_file bulk.vasp --output_file inside.png ^
          --slice true --slice_inside true --slice_mode sphere --slice_sphere_radius 5
```

### Other formats

```bat
:: molecule without a cell
STMng.exe --reader XYZ --input_file water.xyz --output_file water.png --show_unit_cell false

:: PDB with hydrogens
STMng.exe --reader PDB --input_file protein.pdb --output_file pdb.png ^
          --read_hydrogen true --draw_kind licorice

:: Quantum ESPRESSO output
STMng.exe --reader "Quantum ESPRESSO" --input_file qe.out --output_file qe.png

:: LAMMPS dump without symbols (order must match the file)
STMng.exe --reader LAMMPS --input_file dump.lammpstrj --atoms_types "Fe O" ^
          --output_file lammps.png

:: Gaussian cube, coordinates in Bohr
STMng.exe --reader "Gaussian Cube" --input_file dens.cube --use_bohr true --output_file cube.png
```

### Trajectories

```bat
:: one frame of a VASP XDATCAR trajectory (frame 25)
STMng.exe --reader "POSCAR + XDATCAR" --input_file POSCAR --aux_file XDATCAR ^
          --step 25 --view c --output_file frame25.png

:: energies from an auxiliary ENERGY file, per atom
STMng.exe --reader "POSCAR + ENERGY" --input_file POSCAR --aux_file ENERGY ^
          --energy_per_atom true --output_file frame.png

:: XDATCAR5 (symbols inside the file)
STMng.exe --reader XDATCAR5 --input_file XDATCAR --step 10 --output_file f10.png
```

---

## 4. Examples: movies (rotating structure)

The movie reuses every camera and style option of the image; only the frame loop
is added. The background is transparent unless `--transparent false` is given.

```bat
:: 3 second turntable, transparent, 800x600
STMng.exe --reader POSCAR --input_file Fe2O3.vasp --output_file spin.webm ^
          --frames 75 --fps 25 --width 800 --height 600

:: PowerPoint-friendly mp4, white background, 1080p
STMng.exe --reader POSCAR --input_file Fe2O3.vasp --output_file spin.mp4 ^
          --frames 150 --fps 30 --width 1920 --height 1080 ^
          --transparent false --background "#FFFFFF" --draw_quality best

:: seamless loop: turn 360 degrees forth and back
STMng.exe --reader POSCAR --input_file Fe2O3.vasp --output_file loop.webm ^
          --frames 120 --fps 30 --pingpong true

:: half turn, a reveal effect that starts from a known view
STMng.exe --reader POSCAR --input_file Fe2O3.vasp --output_file half.webm ^
          --frames 60 --rotation 180 --view c

:: spin around the crystal c axis instead of the screen vertical
STMng.exe --reader CIF --input_file MoS2.cif --output_file spin_c.webm ^
          --orbit_axis c --frames 100 --view=-y

:: polyhedra turning, with labels, dark background for a seminar
STMng.exe --reader POSCAR --input_file LiFePO4.vasp --output_file poly.mp4 ^
          --polyhedra true --polyhedra_opacity 0.6 --show_labels true ^
          --frames 150 --fps 30 --transparent false --background "#101010"

:: a slice turning, to show the interior
STMng.exe --reader POSCAR --input_file bulk.vasp --output_file slice.webm ^
          --slice true --slice_mode plane --slice_parallel c --slice_percent 50,50,50 ^
          --frames 120 --fps 25

:: slow, high quality rotation for a web page
STMng.exe --reader POSCAR --input_file Fe2O3.vasp --output_file hero.webm ^
          --frames 240 --fps 40 --width 1280 --height 720 --draw_quality best ^
          --timeout 600000
```

Typical settings:

| Use | `--frames` | `--fps` | Duration |
|---|---|---|---|
| Quick preview | 50 | 25 | 2 s |
| Slide / web | 90 | 30 | 3 s |
| Smooth loop (`--pingpong`) | 150 | 30 | 5 s |
| High quality | 300 | 60 | 5 s (heavy) |

---

## 5. Recipes

### Many files at once

```bat
:: one PNG per POSCAR in the folder (cmd.exe)
for %%f in (*.vasp) do STMng.exe --reader POSCAR --input_file "%%f" ^
    --output_file "%%~nf.png" --find_symmetries true --standardize_cell true
```

```powershell
# one short movie per structure (PowerShell)
Get-ChildItem *.vasp | ForEach-Object {
    & STMng.exe --reader POSCAR --input_file $_.FullName `
        --output_file ($_.BaseName + ".webm") --frames 75 --fps 25 `
        --find_symmetries true --standardize_cell true
}
```

```bash
# the same under Git Bash / WSL
for f in *.vasp; do
    STMng.exe --reader POSCAR --input_file "$f" --output_file "${f%.vasp}.png" \
              --find_symmetries true --standardize_cell true
done
```

### Reproduce the same figure in the GUI

```bat
STMng.exe --reader POSCAR --input_file Fe2O3.vasp --output_file fig.png ^
          --find_symmetries true --standardize_cell true --view c ^
          --keep_project fig.stm
:: open STMng normally and load fig.stm: the panel values are the same
```

### Start from a hand-made project

```bat
:: use the node graph and node states of an existing project,
:: then override only what is needed
STMng.exe --project my-pipeline.stm --reader POSCAR --input_file x.vasp ^
          --output_file x.png --draw_kind licorice
```

### Debugging a batch run

```bat
:: see the window and the client progress
STMng.exe --reader POSCAR --input_file x.vasp --output_file x.png -v --show_window

:: a hidden window left behind can be killed with
::   taskkill /F /IM STMng.exe
```

---

## 6. Exit codes and troubleshooting

| Code | Meaning |
|---|---|
| 0 | File written; its absolute path was printed on standard output |
| 1 | Failure: `STMng: ...` on the error stream and in the log file |

Typical messages: `missing --input_file`, `"--output_file x.jpg": supported
extensions are .png, .webm, .mp4 and .mkv`, `Format "FOO" error: Format not
implemented`, `no atoms read from "...". Check --reader, --input_file and
--atoms_types`, `no image produced within XXXXX ms`.

`--help` and `--list_nodes` return 0 and print to standard output.

### Windows console

STMng is a GUI executable: started from `cmd.exe` the messages go to the console
of the parent shell. If nothing appears, redirect them:

```bat
STMng.exe --help > help.txt
STMng.exe --reader POSCAR --input_file x.vasp --output_file x.png 2> errors.txt
```

The log of a failed run is `%APPDATA%\STMng\logs\main.log`.

### The program exits without a message, or shows an Electron error dialog

Run it with `-v` and look at the first line:

```
STMng.exe ... -v
STMng: start D:\Install\STMng\STMng.exe, cwd "D:\work", temp "C:\Users\me\AppData\Local\Temp"
```

* If the `start` line is missing, the program died while loading its own modules,
  before any of its code ran: most often a blocked or missing
  `resources\app.asar.unpacked\build\Release\native.node` or the `symspg.dll`
  that must sit **in that same directory** (antivirus quarantine, incomplete
  copy). A dialog saying "The specified module could not be found" is exactly
  this case: the addon is there, a library it links against is not.
* If the run stops later, the message names the step:
  `STMng: <error> (stage "...", cwd "...", temp "...", session "...")`.
  These four values are enough to see a path problem at a glance.

### "The network path was not found" / "Access denied" on the cache

The batch mode gives every run a private Chromium directory. It is created in
`%TEMP%`; when that directory is not writable (redirected profile, antivirus,
restricted account) the program falls back to a hidden `stmng-batch-*` directory
**next to the output file** and keeps going. If neither place can be written the
run stops with `no writable directory for the batch session (...)` and the
original reason of each attempt.

A message about the cache of a *GUI* run refers to `%APPDATA%\STMng`: close all
STMng windows before starting a batch run, or delete `%APPDATA%\STMng\Cache`
(the GUI rebuilds it).

### The picture is empty or the atoms are missing

1. `-v` shows whether the reader succeeded: `[client] Reading "..." as "POSCAR"`.
2. A wrong `--reader`, or a format without symbols (`LAMMPS`, VASP 4 `POSCAR`,
   `XDATCAR5`) without `--atoms_types`, gives an empty structure.
3. Labels are off by default in batch mode: they are white and would be
   invisible on a transparent background.

### Transparency of a movie

Most players show a transparent WebM over black. For slides use
`--transparent false --background "#FFFFFF"`.

---

## 7. Notes and limitations

* **Console output.** The program is a GUI executable: `--help` and
  `--list_nodes` print correctly if the output is redirected
  (`STMng.exe --help > help.txt`) or if the terminal inherits the handles.
* **One output per run.** For a series of files or frames, call the program once
  per file (see the recipes). `--step` selects one frame of a trajectory.
* **Speed.** Every run starts a hidden Electron window and a GPU context: expect
  a few seconds of startup. The pipeline itself is the same code the GUI uses,
  so the numbers and the appearance match it exactly.
* **Movie encoding.** The frames are encoded with WebCodecs through the same
  `mediabunny` path the GUI capture uses. `.webm` (VP9) is the most portable
  choice; `.mp4` uses H.264 and needs even pixel dimensions, otherwise it falls
  back to VP9 in an MP4 container.
* **GUI-only features.** Camera orbit controls, the orientation gizmo, the
  number-of-bonds legend overlay, the structure writer, fingerprints,
  diffraction, crystal shape and isosurfaces are not rendered in batch mode.
* **Bond per-pair data** (`bonds.perPairData`) is a JSON string; quoting it in
  `cmd.exe` is painful, so prefer `--project` with a prepared `.stm` file.
* **Transparency of a PNG.** The image is written with an alpha channel (colour
  type 6). Editors that flatten alpha on import show white or black.

---

## 8. How it is implemented (for maintainers)

The batch mode is deliberately self-contained, so the main code can keep
evolving without thinking about it:

| File | Role |
|---|---|
| `src/cli/CliOptions.ts` | Declarative table: one row per option (flag → node type + state field). Generates `--help`, parses and validates the values, builds the movie options. |
| `src/cli/CliProject.ts` | Builds the project (graph + node states) used by the batch run, or merges the options into a project given with `--project`. |
| `src/cli/CliMain.ts` | Main process: loads the project, opens the invisible window, writes the PNG or the encoded movie buffer, sets the exit code. |
| `src/cli/CliClient.ts` | Client driver: reads the options, restores the viewer state, triggers the read, renders the image or the movie, saves. |
| `src/cli/CliScene.ts` | Offscreen scene: the same renderers as the viewer, an exact-size `WebGLRenderer`, the camera fitting, `snapshot()` and `movie()`. |
| `src/cli/CliClient.vue` | Route `/cli` entry point (empty page: the canvas is created by `CliScene`). |

The only touches outside `src/cli` are:

1. `src/electron/main.ts` — registers the CLI options and, when `--output_file`
   is present, calls `runCli()` instead of opening the GUI.
2. `src/router/index.ts` — the `/cli` route.
3. `src/electron/preload.ts` — exposes an empty `window.api` for the `/cli`
   route (the GUI titlebar API is not available there).

### Adding support for a new option

One row in the `NODE_OPTIONS` table of `CliOptions.ts`:

```ts
{flag: "my_option", kind: "number", nodeType: NODE_TYPES.draw,
 keys: ["myField"], description: "What it does"},
```

A brand new node option can be used **immediately**, without touching the CLI
code, through `--node_option` (section 9).

### Adding a new graphical node to the batch mode

1. Add the node to `CLI_PROJECT.graph` in `CliProject.ts`.
2. Instantiate its renderer in `CliScene.ts`, ask the node for its `init` state
   and subscribe to its data channel (the `ui/<Node>Ctrl.vue` component is the
   reference for the channel names).
3. Nothing else: the camera fitting uses the whole scene, so a new object is
   framed automatically, in the image and in every movie frame.

### Defaults that differ from the GUI

| Item | GUI | Batch |
|---|---|---|
| Background | `#90CEEC` opaque | transparent |
| Atom labels | on | off |
| Camera | orthographic, (5,3,5) | orthographic, (5,3,5), fitted to the structure |
| Snapshot size | window size | `--width` x `--height`, device pixel ratio forced to 1 |

---

## 9. The `--node_option` escape hatch

Every state field of every node can be set from the command line without
touching the CLI code:

```
--node_option <node-type>.<field>=<value>
```

```bat
--node_option draw.drawQuality=4
--node_option symmetry.displayMode=table
--node_option bonds.perPairData="[{""pair"":""Fe-O"",""scale"":1.2}]"
```

Node types: `structure-reader`, `compute-symmetries`, `draw-unit-cell`,
`compute-bonds`, `draw-polyhedra`, `slice-structure`, `draw-structure`,
`viewer-3d`.

`STMng.exe --list_nodes` prints the types and the fields the CLI knows by name;
any other field accepted by the node `loadStatus()` also works. Values are
converted to `true`/`false`, numbers, JSON arrays/objects, or kept as text.

This is the intended way to expose a **new** node option immediately: use
`--node_option` first, and add a friendly flag later only if it is used often.

---

## 10. Linux and headless machines

The same command line works with the AppImage, only the executable name changes:

```bash
chmod +x STMng-1.71.0.AppImage
./STMng-1.71.0.AppImage --reader POSCAR --input_file Fe2O3.vasp --output_file Fe2O3.png
```

A desktop with a working GPU needs nothing else. On a server, in a container or
under a batch scheduler there is no GL driver: batch mode asks Chromium for the
software rasteriser automatically, so the renderer still produces the image.
When the kernel does not allow the Chromium sandbox (containers, some WSL
setups) add the switch through `-x`:

```bash
./STMng-1.71.0.AppImage -x no-sandbox --reader POSCAR \
    --input_file Fe2O3.vasp --output_file Fe2O3.png
```

`-x` takes a comma separated list of extra Chromium switches, for example
`-x "no-sandbox,disable-dev-shm-usage"` on a machine with a small `/dev/shm`.

The AppImage unpacks itself into a temporary directory on start; to run it from
a read-only location or to inspect the payload use
`./STMng-1.71.0.AppImage --appimage-extract` and run `squashfs-root/stm-ng`.

Notes specific to Linux:

* the native addon is `resources/app.asar.unpacked/build/Release/native.node`
  and needs `libsymspg.so.2`, which the AppImage puts in its root and exposes
  through `LD_LIBRARY_PATH`; when you run the unpacked directory by hand, set
  `LD_LIBRARY_PATH=$PWD` first;
* `%TEMP%`/`$TMPDIR` handling and the transparency of the output are the same
  as on Windows.
