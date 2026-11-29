---
description: Use when Pedro pastes a Bluebeam Revu Markups List (CSV, TSV, or XML summary). Read it with bluebeam. Before any buy quantity, call bluebeam with familias so the host builds the purchase.
---

# Lista de marcas de Bluebeam

Revu no está conectado. Pedro exporta y pega.

Export que sirve: Markups List, Summary, CSV. Column headers on. Columnas: Subject, Label, Page Label, Space, Length, Count, Measurement, Unit. Si puede, que incluya las marcas y no una segunda copia de los totales. Si el archivo trae totales, `bluebeam` los deja fuera de `paraRollup`.

1. Llama `bluebeam` con el texto completo, encabezados incluidos.
2. Si solo quiere leer, para ahí. No vuelvas a sumar. `paraRollup` es lo que entraría.
3. Si quiere la compra, llama `bluebeam` con el mismo texto y `familias`: una por cada `partida` de `paraRollup`. Tú pones la familia. No pases cantidad, unidad, área ni plano.
4. Si `compra.listo` no es true, no des un número. Completa `sinFamilia` y llama de nuevo.
5. Si `compra.listo` es true, copia `compra.grupos`. No llames `rollup-materiales` con esas filas. Un nombre en `familiasSinFila` no está en la compra.
6. Si `partida` es null o el motivo es `asunto_es_herramienta`, pregunta el material. "Length" o "Count" es la herramienta de Revu, no la partida.
7. `unidad_ausente`, `nube_sin_largo`, `area_no_entra` y `volumen_no_entra` no entran. Pídele la medida en Revu.
8. `conteo` y `subida` no se suman al largo. Totales de grupo, padres, área y volumen ya quedaron fuera.
9. Un comentario de homerun o feeder no arma el circuito. Falta desde y hasta.
