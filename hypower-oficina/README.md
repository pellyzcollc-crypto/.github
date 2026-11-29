# hypower-oficina

Desk for the Hypower electrical superintendent. It turns a pasted Bluebeam Revu markups list into a buyout, keeps homerun and feeder rows, and drafts text for Outlook, Procore, and field notes.

Revu, Procore, Outlook, Smartsheet, Navisworks Freedom, and OpenSpace are not connected. The desk drafts. Pedro copies the result into the real program. Counts, lengths, prices, dates, and RFI numbers come from Pedro or from a tool result.

Coding agents: read `AGENTS.md` before editing. This page is the operator and developer guide.

## Layout

| Path | Role |
| --- | --- |
| `bot/agent.ts` | Desk definition. Model `grok-4.7`. |
| `bot/instructions.md` | Always-on prompt. Routes work to one specialist at a time with `task`. |
| `bot/subagents/<id>/` | Specialist prompt. No tool files of its own. |
| `bot/tools/<name>.ts` | One server tool. The filename is the tool name. |
| `bot/lib/bluebeam-lista.ts` | Markups parser. Import-only. Not a tool. |
| `bot/skills/bluebeam/SKILL.md` | When to call `bluebeam` before any buy quantity. |
| `bot/hooks/memory.ts` | Shared journal at `memory/journal.jsonl` (gitignored). |
| `evals/` | Filesystem evals. `bot/evals/` is ignored. |

| Specialist | Use |
| --- | --- |
| `materiales` | Pasted takeoff, buyout, vendor price request. |
| `circuitos` | Homerun and feeder rows, then a TSV for Smartsheet. |
| `correo` | Outlook classification and a draft. Drafts only. |
| `procore` | RFI, daily, form, document, or report text to paste. |
| `campo` | Notes from Navisworks Freedom (viewer only) or OpenSpace. |

## Buyout path

1. Pedro exports the Markups List summary (CSV, TSV, or XML) with column headers on, and pastes it.
2. `bluebeam` reads the paste. It does not open Revu and does not apply waste.
3. Copy `paraRollup` into `rollup-materiales`. The desk sets `familia`. Copy `cantidad`, `unidad`, `area`, and `plano`.
4. Buy quantities are `cantidadNeta`, `factorDesperdicio`, and `cantidadCompra` from that tool.
5. Save only when Pedro asks. `cuaderno` operation `leer` first. `guardar_proyecto` when no project exists, then `guardar_buyout` with the groups the rollup returned. Stored prices stay `pendientes`.
6. A homerun or feeder comment is not a circuit. `circuitos` needs `desde` and `hasta`, then writes TSV with this header:

```text
tipo	id	desde	hasta	descripcion	panel	circuito	voltaje	polos	amperaje	conduit	conductores	largoFt	area	plano	estado	notas
```

`largoFt` is the feet value `bluebeam` already measured. The desk does not calculate a missing length.

## `bluebeam`

`bot/tools/bluebeam.ts` takes one field, `texto` (1 to 500,000 characters), and returns `leerListaBluebeam`.

A row is in `paraRollup` only when `entraEnCompra` is true: no `motivo`, a part name, a unit, and a quantity greater than 0. Each buy object is `{ partida, cantidad, unidad, area, plano }`. `unidad` is `ft`, `m`, or `ea`. `area` is the Space column. `plano` is the sheet label. `conteo` and `subida` stay on the row and are not copied.

Part name: the Label column when it is filled, otherwise Subject. Subject values that are Revu tools (`Length`, `Count`, `Cloud`, and the other names in `HERRAMIENTAS`) do not become the part name.

Headers are recognized in English or Spanish: Subject, Label, Page Label, Sheet, Space, Length, Measurement, Count, Quantity, Area, Volume, Unit, Comments, Author, Status, Layer, ID, Parent, Rise/Drop, and the matching Spanish names (`Asunto`, `Largo`, `Conteo`, `Etiqueta de pagina`, …). The first recognized column wins. A repeated header is kept in `extra` (at most 8 columns, 500 characters each). Color, dates, and coordinates are dropped.

Delimiter: tab when tabs are at least as common as commas and semicolons (`formato: "tsv"`). Semicolon when semicolons outnumber commas (reported as `csv`). Otherwise comma. A leading BOM is ignored. XML is used when the paste starts with `<`. A `"` after a digit is the inch mark in `20'-6"`. A `"` at the start of a cell is a CSV quote.

| Paste | Result |
| --- | --- |
| `120 ft`, `20'-6"`, `6 in` | `120` ft, `20.5` ft, `0.5` ft |
| `15 m`, `1500 mm` | `15` m, `1.5` m |
| Count column `24` with unit `ea` | `24` ea |
| `24` in the Length column, even with unit `ea` | `sin_medida` (counts belong in Count, Measurement, or Quantity) |
| Bare `10` and no unit | `unidad_ausente` |
| Area or volume | `area_no_entra` or `volumen_no_entra` |
| Subject `Length` and empty Label | `asunto_es_herramienta` |
| Subject `Length`, Label `EMT 3/4`, `10 ft` | buy row `EMT 3/4`, `10` ft |
| Cloud, or a comment matching homerun / home run / feeder, with no length | `nube_sin_largo` |
| Comment only | `respuesta` |

On a length row, Count is informational and only when it is greater than 1. It is not added to the length. Rise/Drop is stored as `subida` and is not added to the quantity.

Group totals stay out of `paraRollup` so the same length is not bought twice.

- Subject or Label is exactly `Grand Total`, `Subtotal`, `Total`, `Totales`, or `Subtotales` (any case): `total_de_grupo`.
- A row with no sheet and no parent, whose quantity is within 0.02 of the sum of the sheet rows for the same part and unit: `total_de_grupo`. One sheet row plus a blank total is dropped. One sheet row plus a total that still has a label, comment, space, author, or layer is kept, so both can enter the buy list.
- A row whose `ID` is the parent of other rows, and whose length is within 0.02 of those children: `grupo_padre`. A page-less parent that already matches the sum is `total_de_grupo` instead. A parent whose length does not match the children stays in the buy list.

More than 2,000 data rows returns `reconocido: false` and `motivo: "demasiado_filas"` with no rows. An empty paste is `vacio`. A table with no measurement header is `sin_encabezado`, and `primeraFila` holds the first row (up to 12 cells). A column named exactly `Page` or `Pagina` becomes the sheet label when any cell contains a letter. A numeric page index stays `pagina` and does not fill `plano`.

Checked paste:

```csv
Subject,Page Label,Space,Length,Count,Unit
EMT 3/4,E-201,Level 2,120 ft,,ft
THHN #12,E-201,Level 2,400 ft,,ft
4SQ,E-201,Level 2,,24,ea
```

`paraRollup` is those three rows: 120 ft, 400 ft, and 24 ea, each with area `Level 2` and plano `E-201`.

```bash
npx agent-sdk tool call bluebeam --dir . --json \
  --input '{"texto":"Subject,Page Label,Space,Length,Count,Unit\nEMT 3/4,E-201,Level 2,120 ft,,ft\nTHHN #12,E-201,Level 2,400 ft,,ft\n4SQ,E-201,Level 2,,24,ea\n"}'
```

## `rollup-materiales`

The only place waste is applied. Input is `lineas` (at least one) plus optional `proyectoId` and `factores`. Each line is `partida`, `familia`, `cantidad`, `unidad`, and optional `area`, `plano`, and `spec`.

| `familia` | Office factor |
| --- | --- |
| `conduit`, `cable` | 0.10 |
| `soporte`, `herraje`, `otro` | 0.05 |
| `dispositivo`, `tablero` | 0 |

`unidad` is `ft`, `m`, `ea`, or `set`. `bluebeam` never emits `set`. A passed factor replaces the office value for that family. Each factor is from 0 to 1. The office factors are not a code requirement.

Lines group by part name, family, unit, and spec (trimmed, case-insensitive). Areas and sheets accumulate. Net quantity is the sum. Buy quantity is `Math.ceil(net * (1 + factor) - 1e-9)`, so an exact product stays whole and any fraction rounds up to the next integer. One each of `herraje` at 5% buys 2.

From the paste above, with families conduit, cable, and dispositivo: buy 132 ft, 440 ft, and 24 ea. `precios` is always `"pendientes"`. `origen` is `"conteo_recibido"`. The tool does not read a drawing and does not save.

## `cuaderno`

Idempotent notebook in `ctx.host.kv`. Call `leer` before assuming which job is active.

| `operacion` | What it writes |
| --- | --- |
| `guardar_proyecto` | `oficina:proyecto:<id>` and sets `oficina:activo` |
| `leer` | Active id, project, circuit count, whether a buyout exists |
| `upsert_circuito` | `oficina:circuito:<proyectoId>:<id>` and the id list `oficina:circuitos:<proyectoId>` |
| `listar_circuitos` | Rows for one project, optional `tipo` filter |
| `guardar_buyout` | `oficina:buyout:<proyectoId>` |
| `leer_buyout` | That record, or null |

Ids match `^[A-Za-z0-9][A-Za-z0-9_-]{0,64}$`. A project needs `id` and `nombre`. A circuit needs `id`, `proyectoId`, `tipo` (`homerun` or `feeder`), `desde`, and `hasta`. `estado` is `layout`, `contado`, `pedido`, or `instalado`. `upsert_circuito` and `guardar_buyout` return `guardado: false` and `motivo: "proyecto_ausente"` until the project exists. A saved buyout keeps `precios: "pendientes"`. The same id and the same payload overwrite in place.

## Setup

Node 22.13 or newer. Use Node for the CLI. From this directory:

```bash
npm ci
npm run check
npx agent-sdk validate --dir .
npx agent-sdk info --dir . --json
```

`npm run check` is `tsc --noEmit`. The SDK runs `bot/` through tsx, so nothing is compiled. `npm run dev` is `agent-sdk dev` and stays up. `validate`, `info`, and `tool call` do not need a Cursor credential. A model turn (`run`, `eval`, or chat in `dev`) does. The lockfile pins `@grok/agent-sdk` 0.6.0. `.env`, `.env.local`, and `memory/` are gitignored.

`evals/smoke.eval.ts` expects the 132 / 440 / 24 buy quantities. `evals/bluebeam.eval.ts` expects a paste to call `bluebeam` and to leave `rollup-materiales` and `cuaderno` uncalled when the message says to read only.

## Troubleshooting

| What you see | What it means |
| --- | --- |
| `motivo: "sin_encabezado"` | The header row is missing. Turn column headers on in the Markups List summary. |
| `motivo: "demasiado_filas"` | More than 2,000 data rows. Split the export. The tool also rejects a paste over 500,000 characters. |
| Buy quantity is about double | A group total or a parent whose length did not match its children stayed in `paraRollup`. Check `motivo` on the page-less rows. |
| `Length` or `Count` shows up as the part | The material was never put in Label. |
| A count disappeared | It was in the Length column, or it was on a length row (`conteo` is not added). |
| `cantidadCompra` is larger than the paste | Waste and integer rounding ran in `rollup-materiales`. Copy its numbers. Applying the factor again doubles the waste. |
| `proyecto_ausente` | `guardar_proyecto` has not been called for that id. |
| A price looks secured | The notebook only stores `pendientes`. A secured price is something Pedro said, not a tool result. |
