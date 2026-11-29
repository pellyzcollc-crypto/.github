// Une paraRollup con la familia que pone el modelo y llama el cálculo de
// rollup-materiales. No clasifica, no suma conteo ni subida, y no abre Revu.

import type { ListaBluebeam } from "./bluebeam-lista.js";
import {
  calcularRollup,
  type FactoresRollup,
  type Familia,
  type LineaRollup,
  type ResultadoRollup,
} from "../tools/rollup-materiales.js";

export type AsignacionFamilia = {
  partida: string;
  familia: Familia;
};

export type CompraDesdeLista = {
  listo: boolean;
  motivo: string | null;
  sinFamilia: string[];
  familiasSinFila: string[];
  contradicciones: string[];
  lineas: LineaRollup[] | null;
  grupos: ResultadoRollup["grupos"] | null;
  resumenFamilias: ResultadoRollup["resumenFamilias"] | null;
  precios: "pendientes" | null;
  proyectoId: string | null;
  origen: "lista_de_marcas" | null;
  notaFactores: string | null;
};

function clavePartida(partida: string): string {
  return partida.trim().toLowerCase();
}

function vacia(
  motivo: string,
  proyectoId: string | undefined,
  extra: Pick<CompraDesdeLista, "sinFamilia" | "familiasSinFila" | "contradicciones">,
): CompraDesdeLista {
  return {
    listo: false,
    motivo,
    sinFamilia: extra.sinFamilia,
    familiasSinFila: extra.familiasSinFila,
    contradicciones: extra.contradicciones,
    lineas: null,
    grupos: null,
    resumenFamilias: null,
    precios: null,
    proyectoId: proyectoId ?? null,
    origen: null,
    notaFactores: null,
  };
}

export function compraDesdeLista(
  lista: ListaBluebeam,
  pedido: {
    familias: AsignacionFamilia[];
    factores?: FactoresRollup;
    proyectoId?: string;
  },
): CompraDesdeLista {
  const clavesRollup = new Set(lista.paraRollup.map((fila) => clavePartida(fila.partida)));
  const asignadas = new Map<string, Familia>();
  const contradicciones: string[] = [];
  const familiasSinFila: string[] = [];
  const vistasSinFila = new Set<string>();

  for (const item of pedido.familias) {
    const clave = clavePartida(item.partida);
    if (clave.length === 0) continue;
    const previa = asignadas.get(clave);
    if (previa === undefined) asignadas.set(clave, item.familia);
    else if (previa !== item.familia && !contradicciones.includes(item.partida.trim())) {
      contradicciones.push(item.partida.trim());
    }
    if (!clavesRollup.has(clave) && !vistasSinFila.has(clave)) {
      vistasSinFila.add(clave);
      familiasSinFila.push(item.partida.trim());
    }
  }

  const sinFamilia: string[] = [];
  const vistasSin = new Set<string>();
  for (const fila of lista.paraRollup) {
    const clave = clavePartida(fila.partida);
    if (asignadas.has(clave) || vistasSin.has(clave)) continue;
    vistasSin.add(clave);
    sinFamilia.push(fila.partida);
  }

  const extra = { sinFamilia, familiasSinFila, contradicciones };
  if (!lista.reconocido) return vacia(lista.motivo ?? "lista_no_reconocida", pedido.proyectoId, extra);
  if (lista.paraRollup.length === 0) return vacia("sin_filas_de_compra", pedido.proyectoId, extra);
  if (contradicciones.length > 0) return vacia("familia_contradictoria", pedido.proyectoId, extra);
  if (sinFamilia.length > 0) return vacia("sin_familia", pedido.proyectoId, extra);

  const lineas: LineaRollup[] = lista.paraRollup.map((fila) => {
    const familia = asignadas.get(clavePartida(fila.partida));
    if (familia === undefined) {
      throw new Error("familia ausente después del filtro");
    }
    const linea: LineaRollup = {
      partida: fila.partida,
      familia,
      cantidad: fila.cantidad,
      unidad: fila.unidad,
    };
    if (fila.area !== null) linea.area = fila.area;
    if (fila.plano !== null) linea.plano = fila.plano;
    return linea;
  });

  const resultado = calcularRollup({
    proyectoId: pedido.proyectoId,
    factores: pedido.factores,
    lineas,
  });

  return {
    listo: true,
    motivo: null,
    sinFamilia: [],
    familiasSinFila,
    contradicciones: [],
    lineas,
    grupos: resultado.grupos,
    resumenFamilias: resultado.resumenFamilias,
    precios: resultado.precios,
    proyectoId: resultado.proyectoId,
    origen: "lista_de_marcas",
    notaFactores: resultado.notaFactores,
  };
}
