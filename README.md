# Emergy Diagrammer

A browser tool for drawing energy systems diagrams in H.T. Odum's Energy Systems Language and
evaluating them with emergy accounting. Written for ARCH 751 as a successor to EmSim
(Valyi & Ortega 2004), from scratch. It needs no installation: students open a web page.

**Open the app:** https://brahamw.github.io/7510_EmergyDiagrammer/ (after GitHub Pages is turned on;
see below). You can also download the repository and double-click `index.html`; it works offline.

## What it does

- **Draw**: drag the course symbols (sources with icons, storage, producer, consumer, process,
  interaction, switch, transaction, heat sink, outputs, a house or box boundary) onto the canvas,
  and connect them by dragging from the blue dot on a symbol. Pathways can carry energy,
  material, information (dashed) or money (dashed green). A control line (dotted) shows a switch or
  interaction reading the quantity of a storage, or a flow; it draws nothing and carries no emergy.
- **Account**: give each source an amount and a UEV (picked from the course UEV library), give pathways
  their energy flows, and mark which multiple outputs are *splits* and which are *co-products*.
  Emergy (empower) and transformity are computed for every component and pathway by
  **track summing** (Odum 1996, ch. 6):
  1. each source is followed separately along every pathway;
  2. at a split, emergy divides in proportion to the energy on the branches;
  3. each co-product carries the full emergy of the process;
  4. a track stops where it reaches a component it already passed through (feedback is not counted twice);
  5. where co-products of one process meet again, only the largest contribution counts
     (Valyi & Ortega 2004);
  6. sun, wind, rain and other global renewable co-products are not added together (largest counts).
  Money pathways and flows to heat sinks carry no emergy.
- **Interactions and switches**: each pathway into an interaction or switch is a named input arm
  (A, B, … shown on the diagram). Students pick a function from Odum's *Systems Ecology* (1983)
  ch. 8 – multiplier k·A·B, additive, constant-gain amplifier, divisor, exponential, drag, quadratic,
  limiting factor (Monod), two-factor resistance model, threshold switches, or a switch on part of
  the time – or write their own equation with named constants. The result J becomes the output
  flow, so transformities follow. Any pathway flow may also be a formula (`=0.25*J`), and storages
  can have a named quantity (e.g. `Q`) for use in equations such as `if(Q >= T, k*B, 0)`.
  Equations are parsed by a small built-in language (`js/expr.js`); no JavaScript is evaluated.
- **Sources and pathways**: a pathway from a source carries the source's amount. Leave its flow blank to
  take the amount, or, with several pathways, leave one blank to take the remainder. A blank amount is
  the sum of the pathways. If both are given and disagree, the app says so and the amount sets the emergy.
- **Time units**: each flow and source amount can be per second, hour, day or year (or type `J/s`).
  It is converted to the diagram's time unit, which is used in all results (1 yr = 365 days).
  Formula results are always in the diagram's unit.
- **Splits**: *Split this pathway* puts a split point on a pathway (Odum 1983, Fig. 8-6). A branch
  carries a share of the flow (`25%`, k·J0), a fixed flow, a formula in `J`, or what is left (J1 − J2).
  Emergy divides in proportion, so the transformity is the same on every branch. Flows of one kind can
  also merge at the same symbol (Fig. 8-1a). A control line from a split point
  reads the flow without drawing from it, like the sensor in Fig. 8-6e.
- **Storages over time**: a storage follows dQ/dt = inflows − outflows, including heat losses. The
  *Simulation* tab integrates all storages together (4th-order Runge–Kutta), re-evaluating every
  equation as quantities change, and warns when the time step is too large or a storage runs empty.
  On a pathway leaving a storage, `Q` is its quantity, e.g. `=0.1*Q`. The emergy evaluation itself
  assumes steady state; *Use final quantities* evaluates the diagram at the end of a run.
  A line in the Diagram panel may be a variable, e.g. `R = J/(1 + k*Q)`, using the names of storages and
  sources. A *constant force* source supplies whatever is drawn from it. Runs use Runge–Kutta, or Euler to
  repeat a spreadsheet; quantities, variables and flows can be plotted and saved as CSV.
- **Matrix method**: the *Matrix* tab solves the diagram as simultaneous equations, M = (I − F)⁻¹ S (Odum
  1996, Fig. 14.5: ε = E(X − x)⁻¹), and compares it with track summing, first with splits and co-products as
  marked and then with every output split (input–output analysis). They agree unless there is feedback or
  co-products meet again. Fig. 6.8 as marked has no matrix solution, because its loops return more than they take.
  Where part of a flow is simply recycled the matrix keeps the total: with 20% returned, the output carries all
  the emergy, while track summing stops the returning track and gives the output 80%.
- **Read**: switch the pathway labels between *Energy*, *Emergy* and *Transformity* (the three panels
  of Odum's Fig. 6.8). The *Tracks* tab lists every track reaching a selected component, in the style
  of Odum's figure legends. The *Evaluation table* tab gives the standard emergy table (R, N, M, S,
  F, U), output UEVs and the indices EYR, ELR, ESI, %R and EIR.
- **Files**: work is autosaved in the browser; *Save*/*Open* use `.emergy.json` files that students
  can submit. In Chrome and Edge, *Save as…* and *Export* let you choose any folder, including a Google Drive
  folder synced by Google Drive for desktop, and *Save* then writes to the same file. Brave, Firefox
  and Safari do not allow this; files follow the browser's download setting, which can be set to ask
  for a folder each time (*Save as…* explains how). *Export* gives SVG or PNG of the diagram and CSV of the table.

All UEVs are relative to the **1.20E25 sej/yr** baseline (Brown et al. 2016). Each source has a
converter for UEVs published with older baselines.

## Emergy Accounting

`accounting.html` is a second page for the emergy accounts of a whole building. It replaces the course workbook
and uses the same UEV library (`js/uev_library.js`) as the Diagrammer.

- **Inputs, Energy, Construction**: each value is entered once. Energy by source is divided among end uses;
  construction is mass × UEV ÷ life, with a list of building contents.
- **Summary tables**: *Categories* and *Site, Shelter, Setting*, in the format used in emergy research. Both are
  added up from the same inputs, so their totals agree. Click a row to see its calculation.
- **Different buildings**: start from a house, office, school or other building. Inputs, formulas, table sections, energy
  sources and construction groups can be changed, added or removed.
- **UEVs**: from the library, entered for the project, or a weighted mix such as a regional grid.
- **Ellis House** is the example, with the workbook's values. Its *Review* page lists inconsistencies in the workbook; each
  correction can be applied or taken back. Rows agree with the workbook within 0.2%: library UEVs are
  rounded to four figures, and rain is 23,460 sej/J there and 23,500 in the workbook. Unlike the workbook, all energy rows refer to note 12.
- **Files**: `.accounting.json`; *Export to Excel* writes both tables with formulas, the numbered notes and the UEVs.

## Test case

Odum (1996), *Environmental Accounting*, Figure 6.8, pp. 100–101 is built in (Examples menu) and
checked by the tests: emergy to A = 28,250, B = 18,500, C = 27,500, D = 30,000, E = 15,000,
exports Y = 7,500 and Z = 30,000 sej/time, and the transformities of Fig. 6.8c.

Four minimodels from Odum & Odum (2000) are built in as simulation examples and checked against their Excel
versions. PREYPRED matches every row. NONRENEW, RENEW and 2SOURCE reach the same end points; the sheets run
about one step late because they hold Q for the first step (and RENEW and 2SOURCE use the R of the step before).

```
node tests/test_engine.js
node tests/test_accounting.js
```

## Files

| file | what it is |
|---|---|
| `index.html`, `css/style.css` | The page. |
| `js/engine.js` | Units, equation resolution, storage simulation, matrix method, track summing, evaluation table and indices. No browser dependencies; runs in Node for the tests. |
| `js/expr.js` | Expression parser for interaction, switch and pathway equations. |
| `js/app.js` | Editor: canvas, palette, inspector, tables, files. |
| `js/symbols.js` | Course symbol set (shapes and source icons) and the palette. |
| `js/uev_library.js` | UEV library, generated from the course workbook. Do not edit by hand. |
| `accounting.html`, `css/accounting.css`, `js/accounting_app.js` | The accounting page. |
| `js/accounting_engine.js` | Accounting calculations; runs in Node. |
| `js/accounting_models.js`, `js/accounting_data.js` | The Ellis House and the blank buildings made from it. |
| `js/accounting_export.js`, `js/xlsx_min.js` | Excel export, without a library. |
| `js/examples.js` | Built-in examples (Odum 1996 Fig. 6.8; an interaction and threshold switch; a rainwater cistern; RENEW, NONRENEW, 2SOURCE and PREYPRED). |
| `tools/build_uev.py` | Rebuilds the UEV library: `python tools/build_uev.py path/to/751_24_X4_UEV_Master.xlsx` (needs `openpyxl`). |
| `tests/test_engine.js` | Engine tests (Node 16+). |

### Diagram file format

```json
{ "format": "emergy-diagram", "version": 1, "title": "...", "timeUnit": "yr",
  "nodes": [ { "id": "S", "type": "source", "x": 70, "y": 340, "w": 56, "h": 56, "label": "Sun",
               "amount": 3.6e13, "unit": "J", "uev": 1, "category": "R", "globalRenewable": true } ],
  "edges": [ { "id": "e1", "from": "S", "to": "A", "kind": "energy", "energy": 3000, "splitGroup": "" } ] }
```

Components may also have `equation` (output J, e.g. `"k*A*B"`), `params` (`"k = 4E-5"`) and,
for storages, `quantity` and `varName`; pathways have a `kind` (`energy`, `material`, `information`, `money`, `control`) and may have `var` (input name) and a formula flow
(`"=0.5*J"`); the diagram may have `params` for shared constants.

Node `outputMode` is `split` (default), `coproduct`, or `custom` (pathways with the same
`splitGroup` split; pathways with none are co-products). A split or merge point is a node of type
`junction`. Sources and pathways may have a `timeUnit` (`s`, `hr`, `day`, `yr`) when it differs from the
diagram's; a pathway `energy` may also be a share (`"25%"`) or blank (the source amount, equation result
or remainder); `sim` holds the simulation `duration`, `dt` and `method` (`rk4` or `euler`). Sources may have a `varName`
and `constantForce`.

## Publishing with GitHub Pages

In the repository on GitHub: *Settings ▸ Pages ▸ Build and deployment ▸ Deploy from a branch*,
branch `main`, folder `/ (root)`. The app is then served at the address above.

## References

- Odum, H.T. 1983. *Systems Ecology: An Introduction*. Wiley. Ch. 8, Intersections.
- Odum, H.T. 1996. *Environmental Accounting: Emergy and Environmental Decision Making*. Wiley. Ch. 6.
- Odum, H.T. & Odum, E.C. 2000. *Modeling for All Scales: An Introduction to System Simulation*. Academic Press.
- Tennenbaum, S.E. 1988. *Network Energy Expenditures for Subsystem Production*. M.S. thesis, University of Florida.
- Valyi, R. & Ortega, E. 2004. Emergy Simulator, an open source simulation platform dedicated to systems ecology and emergy studies. In *Advances in Energy Studies IV*, Campinas, pp. 349–360.
- Brown, M.T. & Ulgiati, S. 2004. Emergy analysis and environmental accounting. *Encyclopedia of Energy* 2: 329–354.
- Brown, M.T., Campbell, D.E., De Vilbiss, C. & Ulgiati, S. 2016. The geobiosphere emergy baseline: a synthesis. *Ecological Modelling* 339: 92–95.

## License

MIT. See `LICENSE`.
