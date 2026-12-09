// src/utils/serieCaderno.ts
//
// Lógica (sem tela) do "Gerar caderno" do filtro novo, com a opção "Em série":
// nome sugerido, sorteio sem repetir e memória da série.
import { partesDe } from "@/utils/filtroBanco";
import type { FiltrosBancoV2 } from "@/services/bancoQuestoesRemoto";

/** Vive só na memória da tela: recarregar o app zera a série. */
export interface SerieCaderno {
  ativa: boolean;
  /** Ids das questões já colocadas em cadernos desta série. */
  usados: string[];
  gerados: number;
  pastaId: string;
  ultimo: { base: string; nome: string } | null;
}

export const SERIE_INICIAL: SerieCaderno = {
  ativa: false,
  usados: [],
  gerados: 0,
  pastaId: "sem-pasta",
  ultimo: null,
};

/** Zera a memória da série, mantendo a caixa e a pasta como estão. */
export function reiniciarSerie(serie: SerieCaderno): SerieCaderno {
  return { ...serie, usados: [], gerados: 0, ultimo: null };
}

/** "Caderno SUS" quando tudo que foi marcado é de uma disciplina só. */
export function nomeBase(selecao: string[]): string {
  const disciplinas = new Set(selecao.map((c) => partesDe(c)[0]).filter(Boolean));
  if (disciplinas.size !== 1) return "Caderno";
  return `Caderno ${Array.from(disciplinas)[0].trim()}`;
}

export function sugerirNome(base: string, serie: SerieCaderno, existentes: string[]): string {
  if (!serie.ativa) return base;
  const nomes = existentes.map((n) => n.trim().toLowerCase());
  let raiz = base;
  let numero = 1;

  if (serie.ultimo && serie.ultimo.base === base) {
    // Continua o nome que a pessoa usou (mesmo que ela tenha editado).
    // Só até 3 algarismos, para não tratar um ano (2026) como número da série.
    const partes = serie.ultimo.nome.match(/^(.*\S)\s+(\d{1,3})$/);
    raiz = partes ? partes[1] : serie.ultimo.nome;
    numero = partes ? Number(partes[2]) + 1 : 2;
  } else {
    const prefixo = `${base.toLowerCase()} `;
    for (const nome of nomes) {
      const resto = nome.startsWith(prefixo) ? nome.slice(prefixo.length) : "";
      if (/^\d{1,3}$/.test(resto)) numero = Math.max(numero, Number(resto) + 1);
    }
  }

  while (nomes.includes(`${raiz} ${numero}`.toLowerCase())) numero++;
  return `${raiz} ${numero}`;
}

export type Sorteio =
  | { tipo: "ok"; ids: string[] }
  /** A série já gastou parte das questões: sobrou menos do que foi pedido. */
  | { tipo: "parcial"; ids: string[] }
  | { tipo: "esgotado" }
  | { tipo: "erro"; mensagem: string };

type Sortear = (
  filtros: FiltrosBancoV2,
  quantidade: number,
) => Promise<{ success: true; ids: string[] } | { success: false; error: string }>;

export async function sortearParaCaderno(
  sortear: Sortear,
  filtros: FiltrosBancoV2,
  quantidade: number,
  usadosNaSerie: string[],
): Promise<Sorteio> {
  const excluir = new Set([...(filtros.excluirIds ?? []), ...usadosNaSerie]);
  const res = await sortear({ ...filtros, excluirIds: Array.from(excluir) }, quantidade);
  if (!res.success) return { tipo: "erro", mensagem: res.error };
  if (res.ids.length === 0) return { tipo: "esgotado" };
  if (usadosNaSerie.length > 0 && res.ids.length < quantidade) {
    return { tipo: "parcial", ids: res.ids };
  }
  return { tipo: "ok", ids: res.ids };
}

export function registrarNaSerie(
  serie: SerieCaderno,
  caderno: { base: string; nome: string; ids: string[] },
): SerieCaderno {
  return {
    ...serie,
    usados: Array.from(new Set([...serie.usados, ...caderno.ids])),
    gerados: serie.gerados + 1,
    ultimo: { base: caderno.base, nome: caderno.nome.trim() },
  };
}
