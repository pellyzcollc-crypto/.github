# hypower-oficina

Desk for the Hypower electrical superintendent. It reads a pasted Bluebeam Revu markups list, builds buy quantities, keeps homerun and feeder rows, and drafts text for Outlook, Procore, and field notes.

Revu, Procore, Outlook, Smartsheet, Navisworks Freedom, and OpenSpace are not connected. The desk drafts. Pedro copies the result into the real program. Counts, lengths, prices, dates, and RFI numbers come from Pedro or from a tool result. A saved price is always `pendientes`.

Coding agents: read `AGENTS.md` before editing. This page is the operator and developer guide for the code on this branch.

## Layout

| Path | Role |
| --- | --- |
| `bot/agent.ts` | Desk definition. Name `Mesa Hypower`, model `grok-4.7`. |
| `bot/instructions.md` | Always-on prompt. Routes work with `task`, one specialist at a time. |
| `bot/subagents/<id>/` | Specialist prompt. No tool files of its own. |
| `bot/tools/<name>.ts` | One server tool. The filename is the tool name. |
| `bot/lib/bluebeam-lista.ts` | Markups parser. Import-only. |
| `bot/lib/bluebeam-compra.ts` | Joins `paraRollup` to a family and calls the rollup math. Import-only. |
| `bot/skills/bluebeam/SKILL.md` | When to pass `familias` before quoting a buy quantity. |
| `bot/hooks/memory.ts` | Shared journal at `memory/journal.jsonl` (gitignored). |
| `evals/` | Filesystem evals. `bot/evals/` is ignored. |

| Specialist | Use |
| --- | --- |
| `materiales` | Pasted takeoff, buyout, vendor price request. |
| `circuitos` | Homerun and feeder rows, then a TSV for Smartsheet. |
| `correo` | Outlook classification and a draft. Drafts only. |
| `procore` | RFI, daily, form, document, or report text to paste. |
| `campo` | Notes from Navisworks Freedom (viewer only) or OpenSpace. |

## Buyout from a pasted list

1. Pedro exports the Markups List summary (CSV, TSV, or XML) with column headers on, and pastes it.
2. `bluebeam` reads the paste. It does not open Revu.
3. Omit `familias` to read only. The return value is the parser result. There is no `compra` field.
4. To buy, call `bluebeam` again with the same `texto` and `familias`: one `{ partida, familia }` per distinct `paraRollup` partida. The host copies `cantidad`, `unidad`, `area`, and `plano`. Do not pass those fields, and do not call `rollup-materiales` with the same rows. A second rollup applies waste again.
5. Quote buy numbers only when `compra.listo` is true. Copy `cantidadNeta`, `factorDesperdicio`, and `cantidadCompra` from `compra.grupos`.
6. Save only when Pedro asks. `cuaderno` operation `leer` first. `guardar_proyecto` when no project exists, then `guardar_buyout` with `compra.grupos`. Stored prices stay `pendientes`.

`familia` is one of `conduit`, `cable`, `soporte`, `dispositivo`, `tablero`, `herraje`, `otro`. The host does not infer it. Matching against `paraRollup.partida` trims and ignores case. A `partida` that is only spaces is ignored.

`bluebeam` input:

| Field | Constraint |
| --- | --- |
| `texto` | Required. 1 to 500,000 characters. |
| `familias` | Optional. At most 2,000 assignments. Absent means read-only. |
| `factores` | Optional. Per-family override from 0 to 1. Replaces the office factor for that family only. |
| `proyectoId` | Optional. Copied onto `compra`. Not looked up in the notebook. |

`compra` when `familias` is present:

| Field | When `listo` is true | When `listo` is false |
| --- | --- | --- |
| `motivo` | `null` | See the table below. |
| `sinFamilia` | `[]` | Partidas in `paraRollup` with no assignment. |
| `familiasSinFila` | Names that were assigned but are not in `paraRollup`. They are not bought. This does not clear `listo`. | Same, plus any failure above. |
| `contradicciones` | `[]` | Partidas given two different families. |
| `lineas`, `grupos`, `resumenFamilias` | The rollup result. | `null` |
| `precios` | `"pendientes"` | `null` |
| `origen` | `"lista_de_marcas"` | `null` |
| `notaFactores` | The office-factor note from the rollup. | `null` |

Checks run in this order. The first hit is `motivo`. Earlier lists stay filled in.

| `motivo` | Cause |
| --- | --- |
| Parser `motivo`, or `lista_no_reconocida` | `reconocido` is false. |
| `sin_filas_de_compra` | Nothing in `paraRollup`. |
| `familia_contradictoria` | The same partida (trim, case-insensitive) has two families. |
| `sin_familia` | At least one `paraRollup` partida has no family. |

A row is in `paraRollup` only when `entraEnCompra` is true: no `motivo`, a part name, a unit, and a quantity greater than 0. Each object is `{ partida, cantidad, unidad, area, plano }`. `unidad` is `ft`, `m`, or `ea`. `area` is the Space column. `plano` is the sheet label. `conteo` and `subida` stay on the row and are not copied. Group totals and a parent whose length matches its children stay out, so the same length is not bought twice.

Part name: the Label column when it is filled, otherwise Subject. Subject values that are Revu tools (`Length`, `Count`, `Cloud`, and the other names in `HERRAMIENTAS`) do not become the part name.

Checked paste. With families `conduit`, `cable`, and `dispositivo`, `compra.grupos` is 132 ft, 440 ft, and 24 ea. `Cloud` is `nube_sin_largo` and is absent from `paraRollup`.

```csv
Subject,Page Label,Space,Length,Count,Unit
EMT 3/4,E-201,Level 2,120 ft,,ft
THHN #12,E-201,Level 2,400 ft,,ft
Cloud,E-202,Level 2,,,
4SQ,E-201,Level 2,,24,ea
```

```bash
npx agent-sdk tool call bluebeam --dir . --json \
  --input '{"texto":"Subject,Page Label,Space,Length,Count,Unit\nEMT 3/4,E-201,Level 2,120 ft,,ft\nTHHN #12,E-201,Level 2,400 ft,,ft\nCloud,E-202,Level 2,,,\n4SQ,E-201,Level 2,,24,ea\n","familias":[{"partida":"EMT 3/4","familia":"conduit"},{"partida":"THHN #12","familia":"cable"},{"partida":"4SQ","familia":"dispositivo"}]}'
```

Two sheets of the same partida, family, and unit collapse into one group. Areas and sheets accumulate. The net sum of a merged group is rounded to 4 decimal places, then the buy quantity is computed once. Lines from `paraRollup` have no `spec`.

## Dictated counts

When Pedro states partida, family, quantity, and unit, and there is no pasted list, call `rollup-materiales`. Do not call `bluebeam`. Its `origen` is `"conteo_recibido"`. `unidad` may be `ft`, `m`, `ea`, or `set`. `bluebeam` never emits `set`.

Lines group by part name, family, unit, and spec (trimmed, case-insensitive). Empty `area`, `plano`, and `spec` are dropped.

## Waste

The only buy math is `calcularRollup` in `bot/tools/rollup-materiales.ts`. Both tools call it. `Math.ceil(net * (1 + factor) - 1e-9)` keeps an exact product whole and rounds any fraction up. One each of `herraje` at 5% buys 2. `10.1` ft of conduit at 10% buys 12.

| `familia` | Office factor |
| --- | --- |
| `conduit`, `cable` | 0.10 |
| `soporte`, `herraje`, `otro` | 0.05 |
| `dispositivo`, `tablero` | 0 |

The office factors are not a code requirement. `precios` is always `"pendientes"`. Neither tool reads a drawing or writes the notebook.

## `cuaderno`

Idempotent notebook in `ctx.host.kv`. Call `leer` before assuming which job is active.

| `operacion` | What it writes |
| --- | --- |
| `guardar_proyecto` | `oficina:proyecto:<id>` and sets `oficina:activo`. Optional `gc`, `fase`, `ubicacion`. |
| `leer` | Active id, project, circuit count, whether a buyout exists. `proyectoId` selects the project. The active id is still returned. |
| `upsert_circuito` | `oficina:circuito:<proyectoId>:<id>` and the id list `oficina:circuitos:<proyectoId>`. |
| `listar_circuitos` | Rows for one project, optional `tipo` filter. A missing list is `filas: []`. A stored row that fails the schema is skipped. |
| `guardar_buyout` | `oficina:buyout:<proyectoId>`. One record per project. The whole record is replaced. |
| `leer_buyout` | That record, or null. It does not check that the project exists. |

Ids match `^[A-Za-z0-9][A-Za-z0-9_-]{0,64}$`. A project needs `id` and `nombre`. A circuit needs `id`, `proyectoId`, `tipo` (`homerun` or `feeder`), `desde`, and `hasta`. `estado` is `layout`, `contado`, `pedido`, or `instalado`. `upsert_circuito` and `guardar_buyout` return `guardado: false` and `motivo: "proyecto_ausente"` until the project exists. Optional fields that are omitted are not stored.

A homerun is device or box to panel. A feeder is gear to gear. `circuitos` asks once for a missing panel and circuit number on a homerun, and for amperage, conduit, and conductors on a feeder, then still saves if Pedro says he will fill them later. It calls `listar_circuitos` before rewriting a list. `estado: "pedido"` is written only when Pedro says so.

The Smartsheet TSV header, one tool row per line, empty cell when the field is absent:

```text
tipo	id	desde	hasta	descripcion	panel	circuito	voltaje	polos	amperaje	conduit	conductores	largoFt	area	plano	estado	notas
```

`largoFt` is the feet value `bluebeam` already measured. The desk does not calculate a missing length. A homerun or feeder comment is not a circuit until `desde` and `hasta` exist.

## Setup

Node 22. Use Node for the CLI, not Bun. From this directory:

```bash
npm ci
npm run check
npx agent-sdk validate --dir .
npx agent-sdk info --dir . --json
```

`npm run check` is `tsc --noEmit`. There is no compile script. `npm run dev` is `agent-sdk dev` and stays up. The lockfile pins `@grok/agent-sdk` 0.6.0. `.env`, `.env.local`, `.agent-serve`, and `memory/` are gitignored.

`evals/smoke.eval.ts` expects the 132 / 440 / 24 buy quantities from a dictated count, with `rollup-materiales` called and `cuaderno` not called. `evals/bluebeam.eval.ts` expects a read-only paste to call `bluebeam` and to leave `rollup-materiales` and `cuaderno` uncalled.

## Troubleshooting

| What you see | What it means |
| --- | --- |
| No `compra` field | `familias` was omitted. The call only read the paste. |
| `compra.listo` is false and `motivo` is `sin_familia` | A `paraRollup` partida has no family. Add it and call `bluebeam` again. Do not invent the quantity. |
| `motivo` is `familia_contradictoria` | The same partida was given two families. The match ignores case and surrounding spaces. |
| `familiasSinFila` is non-empty and `listo` is true | Those names are not in the buy list. The groups are still the buy quantities. |
| `motivo` is `sin_filas_de_compra` | The paste parsed and nothing qualified for `paraRollup`. |
| `motivo` is `sin_encabezado` | Turn column headers on in the Markups List summary. |
| `motivo` is `demasiado_filas` | More than 2,000 data rows. Split the export. The tool also rejects a paste over 500,000 characters. |
| Buy quantity is about double | A group total stayed in `paraRollup`, or `rollup-materiales` was called with quantities that already included waste. |
| `Length` or `Count` shows up as the part | The material was never put in Label. |
| A count disappeared | It was in the Length column, or it was on a length row (`conteo` is not added). |
| `cantidadCompra` is larger than the paste | Waste and integer rounding ran once inside `compra` or `rollup-materiales`. Copy that number. |
| `proyecto_ausente` | `guardar_proyecto` has not been called for that id. |
| A price looks secured | The notebook only stores `pendientes`. A secured price is something Pedro said, not a tool result. |
