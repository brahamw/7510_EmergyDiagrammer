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
  material, information (dashed) or money (dashed green).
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
  can have a named quantity (e.g. `Q`) for use in equations such as `if(Q >= T, k*A, 0)`.
  Equations are parsed by a small built-in language (`js/expr.js`); no JavaScript is evaluated.
- **Read**: switch the pathway labels between *Energy*, *Emergy* and *Transformity* (the three panels
  of Odum's Fig. 6.8). The *Tracks* tab lists every track reaching a selected component, in the style
  of Odum's figure legends. The *Evaluation table* tab gives the standard emergy table (R, N, M, S,
  F, U), output UEVs and the indices EYR, ELR, ESI, %R and EIR.
- **Files**: work is autosaved in the browser; *Save*/*Open* use `.emergy.json` files that students
  can submit; *Export* gives SVG or PNG of the diagram and CSV of the table.

All UEVs are relative to the **1.20E25 sej/yr** baseline (Brown et al. 2016). Each source has a
converter for UEVs published with older baselines.

## Test case

Odum (1996), *Environmental Accounting*, Figure 6.8, pp. 100–101 is built in (Examples menu) and
checked by the tests: emergy to A = 28,250, B = 18,500, C = 27,500, D = 30,000, E = 15,000,
exports Y = 7,500 and Z = 30,000 sej/time, and the transformities of Fig. 6.8c.

```
node tests/test_engine.js
```

## Files

| file | what it is |
|---|---|
| `index.html`, `css/style.css` | The page. |
| `js/engine.js` | Equation resolution, track summing, evaluation table and indices. No browser dependencies; runs in Node for the tests. |
| `js/expr.js` | Expression parser for interaction, switch and pathway equations. |
| `js/app.js` | Editor: canvas, palette, inspector, tables, files. |
| `js/symbols.js` | Course symbol set (shapes and source icons) and the palette. |
| `js/uev_library.js` | UEV library, generated from the course workbook. Do not edit by hand. |
| `js/examples.js` | Built-in examples (Odum 1996 Fig. 6.8; an interaction and threshold switch). |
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
for storages, `quantity` and `varName`; pathways may have `var` (input name) and a formula flow
(`"=0.5*J"`); the diagram may have `params` for shared constants.

Node `outputMode` is `split` (default), `coproduct`, or `custom` (pathways with the same
`splitGroup` split; pathways with none are co-products).

## Publishing with GitHub Pages

In the repository on GitHub: *Settings ▸ Pages ▸ Build and deployment ▸ Deploy from a branch*,
branch `main`, folder `/ (root)`. The app is then served at the address above.

## Planned

Dynamic simulation (storages over time from the same diagrams), as in EmSim.

## References

- Odum, H.T. 1983. *Systems Ecology: An Introduction*. Wiley. Ch. 8, Intersections.
- Odum, H.T. 1996. *Environmental Accounting: Emergy and Environmental Decision Making*. Wiley. Ch. 6.
- Tennenbaum, S.E. 1988. *Network Energy Expenditures for Subsystem Production*. M.S. thesis, University of Florida.
- Valyi, R. & Ortega, E. 2004. Emergy Simulator, an open source simulation platform dedicated to systems ecology and emergy studies. In *Advances in Energy Studies IV*, Campinas, pp. 349–360.
- Brown, M.T. & Ulgiati, S. 2004. Emergy analysis and environmental accounting. *Encyclopedia of Energy* 2: 329–354.
- Brown, M.T., Campbell, D.E., De Vilbiss, C. & Ulgiati, S. 2016. The geobiosphere emergy baseline: a synthesis. *Ecological Modelling* 339: 92–95.

## License

GPL-3.0-or-later. See `LICENSE`.
