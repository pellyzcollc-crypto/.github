# Mesa de oficina Hypower

Proyecto de Agent SDK (`@grok/agent-sdk`) para el trabajo de superintendente: leer una lista de marcas de Bluebeam Revu, calcular el buyout, guardar homeruns y feeders, y dejar listo el texto que Pedro pega en Procore o en Outlook.

Revu, Procore, Smartsheet, Outlook, Navisworks Freedom y OpenSpace siguen cerrados. El correo queda en borrador. Los precios quedan en `"pendientes"` hasta que Pedro diga que un precio está asegurado.

`AGENTS.md` es para quien edita el código. Este archivo es el contrato de uso.

## Puesta en marcha

Desde `hypower-oficina`, con Node 22. El CLI corre en Node.

```bash
npm install
npm run check
npx @grok/agent-sdk validate --dir .
npm run dev
```

`npm run check` typechequea con `tsc --noEmit`. El SDK ejecuta `bot/` con tsx. No hay paso de build.

| Comando | Para qué |
| --- | --- |
| `npm run dev` | Playground local (`agent-sdk dev`) |
| `agent-sdk validate --dir .` | Diagnósticos del proyecto |
| `agent-sdk info --dir . --json` | Herramientas, escritorios y skills descubiertos |
| `agent-sdk run --dir . --message "..."` | Un turno |
| `agent-sdk eval --dir .` | Los evals de `evals/` |
| `agent-sdk tool call <tool> --dir . --input '{...}' --json` | La herramienta, sin turno de modelo |

`serve` apunta a `hypower-oficina`. Apuntarlo a la carpeta padre monta cada proyecto hermano.

`.env`, `.env.local`, `.agent-serve` y `memory/` están en `.gitignore`.

## Arquitectura

`bot/agent.ts` es la mesa (`Mesa Hypower`, modelo `grok-4.7`). El prompt fijo es `bot/instructions.md`. Cada archivo de `bot/tools/` es una herramienta, y el nombre del archivo es el nombre de la herramienta. `bot/lib/` es código compartido y no se descubre.

Los escritorios de `bot/subagents/` no tienen herramientas propias. La mesa delega con `task`, un escritorio a la vez, y ella entrega la respuesta final.

| Pedido | Escritorio | Entrega |
| --- | --- | --- |
| Outlook, borrador, clasificación | `correo` | Bandeja y borrador. Para y CC solo con nombres que Pedro dio |
| Layout, takeoff, buyout, precios | `materiales` | Tabla de compra con los números de `rollup-materiales` |
| RFI, daily, formulario, documento, reporte | `procore` | Texto para pegar en Procore, en inglés salvo que Pedro pida ese hilo en español |
| Homerun o feeder | `circuitos` | Filas en el cuaderno y TSV para Smartsheet |
| Navisworks Freedom u OpenSpace | `campo` | Nota con lo que Pedro vio. Freedom queda como visor |

Cuando el pedido cruza el flujo de layout a compra, el orden es `materiales`, después `circuitos` si hay homeruns o feeders, después `correo` si pidió el texto al proveedor.

Un cálculo de compra, sin guardar y sin armar el paquete, lo hace la mesa con `rollup-materiales`. Si pegó la lista y solo quiere leerla, llama `bluebeam` y no delega.

`bot/hooks/memory.ts` anota cada turno en `memory/journal.jsonl`. Para apagar la memoria, borra ese archivo y la sección Memory de `bot/instructions.md`.

## Flujo de compra

1. Pedro exporta Markups List (Summary, CSV, encabezados activos) y pega el texto con la fila de encabezados.
2. `bluebeam` lee el texto. El desperdicio no se calcula aquí.
3. A `rollup-materiales` pasa solo `paraRollup`, un objeto por línea. La mesa pone `familia`. `cantidad`, `unidad`, `area` y `plano` se copian.
4. La respuesta copia `cantidadNeta`, `factorDesperdicio` y `cantidadCompra`.
5. Si Pedro pide guardar: `cuaderno` con `leer`. Sin proyecto, `guardar_proyecto` con id y nombre. Después `guardar_buyout` con los grupos que devolvió el rollup.

Si dicta partida, familia, cantidad y unidad, y no hay lista pegada, el camino es `rollup-materiales` directo.

La cantidad de compra es `ceil(neta * (1 + factor) - 1e-9)`. Con los factores de oficina, este conteo devuelve 132 ft, 440 ft y 24 ea (`evals/smoke.eval.ts`):

| Partida | Familia | Neta | Factor | Compra |
| --- | --- | --- | --- | --- |
| EMT 3/4 | conduit | 120 ft | 10% | 132 ft |
| THHN #12 | cable | 400 ft | 10% | 440 ft |
| Cajas 4x4 | dispositivo | 24 ea | 0% | 24 ea |

10.1 ft de conduit al 10% da 12 ft: 10.1 × 1.1 = 11.11, y el techo sube a 12.

Factores de oficina, sustituibles por familia en `factores` (cada uno de 0 a 1):

| Familia | Factor |
| --- | --- |
| conduit, cable | 10% |
| soporte, herraje, otro | 5% |
| dispositivo, tablero | 0% |

La nota de la herramienta los describe como factores de oficina, no como requisito de código. El resultado trae `origen: "conteo_recibido"` y `precios: "pendientes"`.

Agrupa por partida (sin distinguir mayúsculas), familia, unidad y spec. Áreas y planos distintos se acumulan en la misma fila. Unidades de entrada: `ft`, `ea`, `m`, `set`.

```bash
npx @grok/agent-sdk tool call rollup-materiales --dir . --json --input \
  '{"lineas":[{"partida":"EMT 3/4","familia":"conduit","cantidad":120,"unidad":"ft","area":"Nivel 2","plano":"E-201"}]}'
```

## bluebeam

`bot/tools/bluebeam.ts` llama a `leerListaBluebeam` en `bot/lib/bluebeam-lista.ts`. Efecto `read`.

Entrada: `texto`, de 1 a 500.000 caracteres. CSV, TSV o XML, con encabezados. Un tab deja `formato` en `"tsv"`. Un separador `;` se lee igual, y `formato` queda en `"csv"`. Si el texto empieza por `<`, se lee como XML. Un BOM inicial se quita.

Tope: 2.000 filas de datos. Por encima, `reconocido` es false, `motivo` es `"demasiado_filas"` y `filas` llega vacío.

La partida es Label. Si Label está vacío y Subject no es el nombre de una herramienta de Revu, la partida es Subject. `Length`, `Count`, `Cloud`, `Area` y sus equivalentes en español (`Longitud`, `Conteo`, `Nube`, `Medida`, …) son herramientas: con Label vacío, la fila sale con `asunto_es_herramienta`.

`paraRollup` lleva solo filas con `entraEnCompra`, partida, unidad y cantidad mayor que 0.

| Campo de `paraRollup` | Origen |
| --- | --- |
| `partida` | Label, o Subject cuando Subject no es una herramienta |
| `cantidad` | El largo, o el conteo si no hay largo. Nunca la suma de los dos |
| `unidad` | `ft`, `m` o `ea` |
| `area` | La columna Space. La columna Area de la medida no entra aquí |
| `plano` | Page Label o Sheet. Una columna Page o Pagina cuyo valor tiene letras también cuenta como plano |

Si hay largo y además un conteo mayor que 1, el conteo queda en `filas[].conteo` y no entra en `paraRollup`. Rise/Drop (`subida`) se guarda en la fila y tampoco se suma.

Pulgadas pasan a pies (`10 in` → `0.8333 ft`). `10' 6"` queda en 10.5 ft. `15 mm` queda en 0.015 m. Área y volumen quedan fuera de la compra.

Una fila entra en compra cuando `motivo` es null, hay partida, hay unidad y la cantidad es mayor que 0.

| `motivo` | Cuándo |
| --- | --- |
| `vacio` | El texto, ya recortado, está vacío. `reconocido` es false |
| `sin_encabezado` | Ninguna columna es Subject, Length, Measurement, Count, Area o Quantity. `reconocido` es false. `primeraFila` muestra el primer renglón leído |
| `sin_filas` | Hay encabezado y ninguna fila de datos |
| `demasiado_filas` | Más de 2.000 filas de datos |
| `unidad_ausente` | Hay un número y no hay unidad en la celda ni en la columna Unit |
| `area_no_entra` | La medida es área (`sq ft`, `sf`, `m2`, …) |
| `volumen_no_entra` | La medida es volumen |
| `nube_sin_largo` | Sin medida, y el asunto es Cloud o Nube, o el texto menciona homerun o feeder |
| `asunto_es_herramienta` | Hay medida, Subject es la herramienta y Label está vacío |
| `total_de_grupo` | Subject o Label es Total, Subtotal, Grand Total, Totales o Subtotales. También una fila sin página ni padre cuya cantidad coincide, con tolerancia 0.02, con la suma de las filas de la misma partida que sí tienen página |
| `grupo_padre` | El id de la fila es padre de hijos de la misma unidad, y su cantidad coincide, con tolerancia 0.02, con la suma de esos hijos. Los hijos siguen en `paraRollup` |
| `sin_medida` | No hay largo, conteo, área ni volumen |
| `respuesta` | Sin medida, sin asunto y sin etiqueta, con comentario |

El total numérico tiene una excepción: si hay una sola fila con página y la candidata trae etiqueta, comentario, espacio, autor o capa, esa candidata sigue en la compra.

Lista medida con el parser. Entran cuatro filas. `Cloud` sale por `nube_sin_largo`. `Grand Total` sale por el nombre, aunque 530 no sea la suma de las otras filas.

```csv
Subject,Label,Page Label,Space,Length,Count,Unit
EMT 3/4,,E-201,Level 2,120 ft,,ft
THHN #12,,E-201,Level 2,400 ft,,ft
Cloud,,E-202,Level 2,,,
4SQ,,E-201,Level 2,,24,ea
Length,EMT 1,,Level 1,10 ft,,ft
Grand Total,,,,530 ft,,ft
```

`paraRollup`:

| partida | cantidad | unidad | area | plano |
| --- | --- | --- | --- | --- |
| EMT 3/4 | 120 | ft | Level 2 | E-201 |
| THHN #12 | 400 | ft | Level 2 | E-201 |
| 4SQ | 24 | ea | Level 2 | E-201 |
| EMT 1 | 10 | ft | Level 1 | null |

`Length` entra como EMT 1 porque Label trae el material.

Un total de grupo que sí suma igual que el detalle deja fuera la fila sin página:

```csv
Subject,Page Label,Length,Unit
EMT 3/4,,520 ft,ft
EMT 3/4,E-201,120 ft,ft
EMT 3/4,E-202,400 ft,ft
```

Entran 120 ft en E-201 y 400 ft en E-202. La fila de 520 ft queda en `total_de_grupo`.

```bash
npx @grok/agent-sdk tool call bluebeam --dir . --json --input \
  '{"texto":"Subject,Page Label,Length,Unit\nEMT 3/4,E-201,120 ft,ft\n"}'
```

## cuaderno

`bot/tools/cuaderno.ts`. Efecto `idempotent`, sobre `ctx.host.kv`. La misma operación con los mismos datos deja el mismo resultado. `leer` va antes de asumir cuál es el proyecto activo.

El id de proyecto y el id de circuito empiezan por letra o dígito y siguen con hasta 64 caracteres de `[A-Za-z0-9_-]`.

| `operacion` | Resultado |
| --- | --- |
| `guardar_proyecto` | Guarda `{ id, nombre, gc?, fase?, ubicacion? }` y lo deja activo |
| `leer` | El proyecto de `proyectoId`, o el activo. Devuelve el proyecto, cuántos circuitos hay y si hay buyout |
| `upsert_circuito` | Crea o sustituye un homerun o feeder. Sin proyecto guardado responde `guardado: false` y `motivo: "proyecto_ausente"` |
| `listar_circuitos` | Las filas del proyecto. `tipo` opcional: `homerun` o `feeder` |
| `guardar_buyout` | Guarda los grupos del rollup. `precios` queda `"pendientes"`. Sin proyecto, el mismo `proyecto_ausente` |
| `leer_buyout` | El buyout guardado, o null |

Un circuito pide `id`, `proyectoId`, `tipo` (`homerun` o `feeder`), `desde` y `hasta`. El estado, si va, es `layout`, `contado`, `pedido` o `instalado`.

Homerun: del dispositivo o la caja al panel. Feeder: de equipo a equipo. En un homerun, panel y circuito se piden una vez si faltan, y la fila se guarda igual si Pedro dice que los completa después. En un feeder, la misma regla vale para amperaje, conduit y conductores.

El TSV de Smartsheet lo redacta el escritorio `circuitos`, una fila por circuito devuelto por `listar_circuitos`. Celda vacía si el campo no está. Encabezado, separado por tabuladores:

```text
tipo	id	desde	hasta	descripcion	panel	circuito	voltaje	polos	amperaje	conduit	conductores	largoFt	area	plano	estado	notas
```

Un comentario de homerun o feeder en la lista de marcas no crea el circuito: faltan desde y hasta. Si esa fila llegó a `bluebeam` con unidad `ft`, ese número puede ir en `largoFt`. Sin largo medido, `largoFt` no va. El estado `pedido` entra cuando Pedro lo dice.

## Cuando algo no entra

| Lo que devuelve la herramienta | Dónde mirar |
| --- | --- |
| `sin_encabezado` | El pegado incluye la fila de encabezados. En Revu: Markups List, Summary, column headers activos |
| `demasiado_filas` | Parte el export en bloques de 2.000 filas de datos o menos |
| `unidad_ausente` | Exporta el largo con unidad (`120 ft`) o incluye la columna Unit |
| `asunto_es_herramienta` | El material va en Label. Subject `Length` o `Count` es la herramienta de Revu |
| `nube_sin_largo` | Mide el largo en Revu y vuelve a exportar |
| `area_no_entra` o `volumen_no_entra` | Esas medidas se quedan fuera de `paraRollup` |
| `proyecto_ausente` | `guardar_proyecto` antes de un circuito o de un buyout |
| Compra distinta a `cantidadCompra` | Copia el número de la herramienta. El techo ya está aplicado |
| El mismo largo dos veces | A `rollup-materiales` va `paraRollup`. El total de grupo y el padre de un grupo ya salieron |

`familia` la pone quien llama a `rollup-materiales`. `bluebeam` no la infiere. `set` es unidad del rollup; la lista de marcas no la emite.

## Evals

`evals/smoke.eval.ts` pide el buyout sin delegar ni guardar, y espera 132, 440 y 24 en la respuesta.

`evals/bluebeam.eval.ts` pide leer la lista sin compra y sin cuaderno. Espera la llamada a `bluebeam` y que la respuesta mencione 120, 400 y 24.

```bash
npx @grok/agent-sdk eval --dir .
```
