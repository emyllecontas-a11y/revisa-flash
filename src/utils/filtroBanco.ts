// src/utils/filtroBanco.ts
//
// Lógica (sem tela) do filtro novo do Banco de Questões.
//
// A árvore tem 3 níveis, com os nomes EXATAMENTE como vêm do banco (sem trim):
//   nível 1 = disciplina | nível 2 = "matéria" (coluna assunto do banco)
//   nível 3 = "assunto" (coluna subassunto do banco)
//
// A seleção é um conjunto de CHAVES. Cada chave é um caminho na árvore
// ([disciplina], [disciplina, matéria] ou [disciplina, matéria, assunto]).
// Uma chave marcada vale para tudo que está abaixo dela.
// A seleção é sempre mantida na forma mais curta possível: se todos os filhos
// de um item estão marcados, fica só o item pai.
import type { NoFiltro } from "@/utils/montarArvoreFiltro";
import type { CaminhoTopico } from "@/services/bancoQuestoesRemoto";

export type Marcacao = "nenhum" | "parcial" | "todos";

/** Escolhas do filtro novo. Formato simples, para guardar em estado/localStorage. */
export interface EscolhasFiltro {
  /** Chaves da árvore (ver chaveDe). */
  selecao: string[];
  bancas: string[];
  /** Anos como texto, igual ao que as funções _v2 esperam. */
  anos: string[];
}

export const ESCOLHAS_VAZIAS: EscolhasFiltro = { selecao: [], bancas: [], anos: [] };

export function chaveDe(partes: string[]): string {
  return JSON.stringify(partes);
}

export function partesDe(chave: string): string[] {
  try {
    const p = JSON.parse(chave);
    return Array.isArray(p) ? p.map(String) : [];
  } catch {
    return [];
  }
}

function acharNo(arvore: NoFiltro[], partes: string[]): NoFiltro | undefined {
  let lista = arvore;
  let no: NoFiltro | undefined;
  for (const nome of partes) {
    no = lista.find((x) => x.nome === nome);
    if (!no) return undefined;
    lista = no.filhos;
  }
  return no;
}

/** Estado (nenhum / parcial / todos) de CADA item da árvore, calculado de uma vez. */
export function mapaDeEstados(arvore: NoFiltro[], selecao: Set<string>): Map<string, Marcacao> {
  const mapa = new Map<string, Marcacao>();

  const visitar = (no: NoFiltro, partes: string[], herdado: boolean): Marcacao => {
    const chave = chaveDe(partes);
    const marcado = herdado || selecao.has(chave);
    let estado: Marcacao;
    if (marcado) {
      for (const f of no.filhos) visitar(f, [...partes, f.nome], true);
      estado = "todos";
    } else if (no.filhos.length === 0) {
      estado = "nenhum";
    } else {
      const filhos = no.filhos.map((f) => visitar(f, [...partes, f.nome], false));
      if (filhos.every((e) => e === "todos")) estado = "todos";
      else if (filhos.some((e) => e !== "nenhum")) estado = "parcial";
      else estado = "nenhum";
    }
    mapa.set(chave, estado);
    return estado;
  };

  for (const d of arvore) visitar(d, [d.nome], false);
  return mapa;
}

function ehDescendenteOuIgual(chave: string, partes: string[]): boolean {
  const p = partesDe(chave);
  return p.length >= partes.length && partes.every((nome, i) => p[i] === nome);
}

/** Se todos os irmãos estão marcados, troca por uma chave só no pai (de baixo para cima). */
function compactar(arvore: NoFiltro[], selecao: Set<string>, partes: string[]): void {
  for (let n = partes.length - 1; n >= 1; n--) {
    const pai = partes.slice(0, n);
    const noPai = acharNo(arvore, pai);
    if (!noPai || noPai.filhos.length === 0) return;
    const todos = noPai.filhos.every((f) => selecao.has(chaveDe([...pai, f.nome])));
    if (!todos) return;
    for (const f of noPai.filhos) selecao.delete(chaveDe([...pai, f.nome]));
    selecao.add(chaveDe(pai));
  }
}

/**
 * Marca ou desmarca um item.
 * - Se ele está todo marcado → desmarca (e, se o que estava marcado era um
 *   item acima dele, "abre" esse item nos irmãos que continuam marcados).
 * - Senão (nenhum ou parcial) → marca tudo dele.
 */
export function alternarItem(
  arvore: NoFiltro[],
  atual: Set<string>,
  partes: string[],
): Set<string> {
  const selecao = new Set(atual);
  const estado = mapaDeEstados(arvore, selecao).get(chaveDe(partes)) ?? "nenhum";

  if (estado !== "todos") {
    for (const c of Array.from(selecao)) if (ehDescendenteOuIgual(c, partes)) selecao.delete(c);
    selecao.add(chaveDe(partes));
    compactar(arvore, selecao, partes);
    return selecao;
  }

  // Desmarcar: primeiro "abre" o item marcado mais alto que cobre este.
  for (let n = 1; n < partes.length; n++) {
    const ancestral = partes.slice(0, n);
    if (!selecao.has(chaveDe(ancestral))) continue;
    selecao.delete(chaveDe(ancestral));
    for (let k = n; k < partes.length; k++) {
      const no = acharNo(arvore, partes.slice(0, k));
      for (const f of no?.filhos ?? []) {
        if (f.nome !== partes[k]) selecao.add(chaveDe([...partes.slice(0, k), f.nome]));
      }
    }
    break;
  }
  for (const c of Array.from(selecao)) if (ehDescendenteOuIgual(c, partes)) selecao.delete(c);
  return selecao;
}

/** Converte a seleção nos "caminhos" que as funções _v2 do servidor recebem. */
export function caminhosDaSelecao(
  selecao: Iterable<string>,
  arvore?: NoFiltro[],
): CaminhoTopico[] {
  const lista: CaminhoTopico[] = [];
  for (const chave of selecao) {
    const p = partesDe(chave);
    if (p.length === 0) continue;
    const no = arvore ? acharNo(arvore, p) : undefined;
    if (no?.reais) {
      lista.push(...no.reais);
      continue;
    }
    if (p.length > 3) {
      // Item fundo que sumiu da árvore: não pode virar "sem filtro" (= todas).
      if (arvore) lista.push({ disciplina: p[0], assunto: p.join(" › ") });
      continue;
    }
    lista.push({
      disciplina: p[0],
      assunto: p.length >= 2 ? p[1] : null,
      subassunto: p.length >= 3 ? p[2] : null,
    });
  }
  return lista;
}

/** Texto curto de um item para os chips: "SUS › Lei 8.142". */
export function rotuloDaChave(chave: string): string {
  return partesDe(chave)
    .map((s) => s.trim())
    .join(" › ");
}

/** Liga ou desliga um valor numa lista (bancas/anos). */
export function alternarNaLista(lista: string[], valor: string): string[] {
  return lista.includes(valor) ? lista.filter((v) => v !== valor) : [...lista, valor];
}

/** Limita a quantidade pedida a 1..total. Texto inválido vira null. */
export function quantidadeValida(texto: string, total: number): number | null {
  if (total <= 0) return null;
  const n = parseInt(texto, 10);
  if (!Number.isFinite(n) || n < 1) return null;
  return Math.min(n, total);
}

export function temEscolhas(e: EscolhasFiltro): boolean {
  return e.selecao.length > 0 || e.bancas.length > 0 || e.anos.length > 0;
}

function semAcento(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Para a caixa de pesquisa da árvore: mantém os itens cujo nome combina com o
 * texto (com tudo que está dentro deles) e os itens pai que levam até eles.
 * Os nomes não mudam, então as chaves continuam as mesmas.
 */
export function filtrarArvorePorTexto(arvore: NoFiltro[], texto: string): NoFiltro[] {
  const termo = semAcento(texto);
  if (!termo) return arvore;
  const podar = (nos: NoFiltro[]): NoFiltro[] => {
    const saida: NoFiltro[] = [];
    for (const n of nos) {
      if (semAcento(n.nome).includes(termo)) {
        saida.push(n);
        continue;
      }
      const filhos = podar(n.filhos);
      if (filhos.length > 0) saida.push({ ...n, filhos });
    }
    return saida;
  };
  return podar(arvore);
}
