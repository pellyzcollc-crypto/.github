import { prompt } from "@grok/agent-sdk";
import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";
import { compraDesdeLista } from "../lib/bluebeam-compra.js";
import { leerListaBluebeam } from "../lib/bluebeam-lista.js";
import { factoresSchema, familias } from "./rollup-materiales.js";

const inputSchema = z.object({
  texto: z
    .string()
    .min(1)
    .max(500_000)
    .describe("CSV, TSV o XML de la Markups List, con la fila de encabezados."),
  familias: z
    .array(
      z.object({
        partida: z.string().min(1).describe("Texto de partida, tal como sale en paraRollup."),
        familia: z.enum(familias),
      }),
    )
    .max(2000)
    .optional()
    .describe("Una familia por partida. Sin este campo, la herramienta solo lee."),
  factores: factoresSchema.optional(),
  proyectoId: z.string().min(1).optional(),
});

export default defineTool({
  description: prompt`
    Lee una lista de marcas pegada desde Bluebeam Revu.
    No abre Revu ni mide el plano.
    Sin familias, solo lee. Con familias, arma la compra desde paraRollup
    y el mismo cálculo que rollup-materiales. Tú pones la familia.
    No pases cantidad, unidad, área ni plano: se copian de la lectura.
    Una fila con entraEnCompra en false no entra. conteo y subida no se suman al largo.
    Totales de grupo, el padre, el área y el volumen ya quedaron fuera.
    Si compra.listo no es true, no hay número de compra.
    Los precios quedan pendientes.
  `,
  inputSchema,
  effect: "read",
  async execute({ texto, familias: asignaciones, factores, proyectoId }) {
    const lista = leerListaBluebeam(texto);
    if (asignaciones === undefined) return lista;
    return {
      ...lista,
      compra: compraDesdeLista(lista, { familias: asignaciones, factores, proyectoId }),
    };
  },
});
