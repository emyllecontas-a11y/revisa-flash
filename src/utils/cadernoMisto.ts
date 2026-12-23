// src/utils/cadernoMisto.ts
//
// Lógica (sem tela) do "caderno misto": vários blocos (cada um com o seu filtro
// e a sua quantidade) que viram um único caderno.
import { nomeCurto } from "@/utils/nomeCurto";
import { partesDe } from "@/utils/filtroBanco";
import type { FiltrosBancoV2 } from "@/services/bancoQuestoesRemoto";

export interface BlocoMisto {
  id: string;
  /** Texto curto do que foi filtrado, para mostrar na tela. */
  rotulo: string;
  quantidade: number;
  /** Foto do filtro no momento em que o bloco foi adicionado. */
  filtros: FiltrosBancoV2;
}

/** Vive só na memória da tela, como a série: recarregar o app zera. */
export interface CadernoMisto {
  blocos: BlocoMisto[];
  /** true = mistura a ordem; false = questões agrupadas, na ordem dos blocos. */
  embaralhar: boolean;
}

export const MISTO_INICIAL: CadernoMisto = { blocos: [], embaralhar: false };

export const NOME_BASE_MISTO = "Caderno misto";

export function totalDoMisto(blocos: BlocoMisto[]): number {
  return blocos.reduce((soma, b) => soma + b.quantidade, 0);
}

/** Há algo filtrado? Evita adicionar sem querer um bloco com "todas as questões". */
export function temFiltroNoBloco(selecao: string[], filtros: FiltrosBancoV2): boolean {
  return !!(
    selecao.length ||
    filtros.bancas?.length ||
    filtros.anos?.length ||
    filtros.tipo ||
    filtros.busca?.trim()
  );
}

export function rotuloDoBloco(selecao: string[], filtros: FiltrosBancoV2): string {
  const partes = selecao.map((c) => partesDe(c).map(nomeCurto).join(" › "));
  for (const b of filtros.bancas ?? []) partes.push(b.trim());
  partes.push(...(filtros.anos ?? []));
  if (filtros.tipo) {
    partes.push(filtros.tipo === "multipla_escolha" ? "Múltipla escolha" : "Certo/Errado");
  }
  if (filtros.busca?.trim()) partes.push(`Busca: "${filtros.busca.trim()}"`);
  return partes.join(" · ") || "Todas as questões";
}

export interface FaltaNoBloco {
  rotulo: string;
  pedidas: number;
  obtidas: number;
}

export type SorteioMisto =
  | { tipo: "ok"; ids: string[] }
  /** Algum bloco não tinha questões novas suficientes. */
  | { tipo: "parcial"; ids: string[]; faltas: FaltaNoBloco[] }
  | { tipo: "esgotado" }
  | { tipo: "erro"; mensagem: string };

type Sortear = (
  filtros: FiltrosBancoV2,
  quantidade: number,
) => Promise<{ success: true; ids: string[] } | { success: false; error: string }>;

/**
 * Sorteia um bloco de cada vez, excluindo o que os blocos anteriores (e a série)
 * já pegaram: a mesma questão nunca entra duas vezes, mesmo com filtros que se
 * cruzam (ex.: "SUS" e "SUS › Lei 8.142").
 */
export async function sortearMisto(
  sortear: Sortear,
  blocos: BlocoMisto[],
  usadosNaSerie: string[],
): Promise<SorteioMisto> {
  const usados = new Set(usadosNaSerie);
  const ids: string[] = [];
  const faltas: FaltaNoBloco[] = [];

  for (const bloco of blocos) {
    const excluir = new Set([...(bloco.filtros.excluirIds ?? []), ...usados]);
    const res = await sortear(
      { ...bloco.filtros, excluirIds: Array.from(excluir) },
      bloco.quantidade,
    );
    if (!res.success) return { tipo: "erro", mensagem: res.error };

    const novos = res.ids.filter((id) => !usados.has(id));
    for (const id of novos) {
      usados.add(id);
      ids.push(id);
    }
    if (novos.length < bloco.quantidade) {
      faltas.push({ rotulo: bloco.rotulo, pedidas: bloco.quantidade, obtidas: novos.length });
    }
  }

  if (ids.length === 0) return { tipo: "esgotado" };
  return faltas.length > 0 ? { tipo: "parcial", ids, faltas } : { tipo: "ok", ids };
}

/** Cópia embaralhada (Fisher-Yates). */
export function embaralharIds(ids: string[], aleatorio: () => number = Math.random): string[] {
  const copia = [...ids];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(aleatorio() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}
