// api/_lib/ia/conectar.ts
//
// Regras das tarefas "conceitos", "relacoes" e "complementos": o que entra, o que sai e por quais
// provedores o texto das anotações pode passar. Funções puras; nada é registrado em log.

import { CATALOGO_MODELOS, type EntradaCatalogo } from "./catalogo.js";
import type { ProvedorIa } from "./tipos.js";

export const TIPOS_RELACAO = [
  "mesmo_conceito",
  "complementa",
  "exemplo_de",
  "parte_de",
  "causa_de",
  "contraste",
  "possivel_contradicao",
  "possivel_duplicata",
] as const;

export type TipoRelacaoIa = (typeof TIPOS_RELACAO)[number];
export type SentidoIa = "nova_para_candidata" | "candidata_para_nova";

export interface ConceitoIa {
  nome: string;
  sinonimos: string[];
  amplos: string[];
}

export interface RelacaoIa {
  n: number;
  tipo: TipoRelacaoIa;
  sentido: SentidoIa;
  confianca: number;
  justificativa: string;
}

export type TarefaConectar = "conceitos" | "relacoes" | "complementos" | "sugerir_cards";

export interface CardSugerido {
  frente: string;
  verso: string;
}

export interface PedidoConectar {
  tarefa: TarefaConectar;
  mensagem: string;
  /** Quantidade de candidatas enviadas (0 em "conceitos"). */
  total: number;
  /** Texto da ficha, para conferir a resposta de "complementos" e "sugerir_cards". */
  ficha?: string;
}

const MAX_FICHA = 1500;
const MAX_CANDIDATA = 600;
const MAX_CANDIDATAS = 8;
const MAX_NOMES = 100;
const MAX_NOME = 80;
const MAX_TEXTO_COMPLEMENTO = 600;
const MAX_RELACIONADAS = 5;
const MAX_ITENS = 3;
const MAX_ITEM = 200;
const MAX_FRENTES = 10;
const MAX_FRENTE_EXISTENTE = 60;
const MAX_FRENTE = 200;
const MAX_VERSO = 400;

// Gemini e OpenRouter ficam de fora para anotações (02_ZETTELKASTEN, seções 6 e 14).
export const PROVEDORES_DE_NOTAS: readonly ProvedorIa[] = ["cloudflare", "groq"];

function temCredencial(provedor: ProvedorIa, env: Record<string, string | undefined>): boolean {
  if (provedor === "cloudflare") return Boolean(env.CLOUDFLARE_ACCOUNT_ID?.trim() && env.CLOUDFLARE_API_TOKEN?.trim());
  if (provedor === "groq") return Boolean(env.GROQ_API_KEY?.trim());
  return false;
}

/** Rotas na ordem de tentativa: ativas no catálogo, permitidas para anotações e com chave. */
export function rotasDeNotas(env: Record<string, string | undefined> = process.env): EntradaCatalogo[] {
  return PROVEDORES_DE_NOTAS.flatMap((p) =>
    CATALOGO_MODELOS.filter((m) => m.provedor === p && m.ativo === true && temCredencial(p, env)),
  );
}

const textoValido = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.trim().length > 0 && v.length <= max;

/** Monta a mensagem a partir do corpo. O cliente nunca escolhe modelo nem instrução. */
export function montarPedido(corpo: unknown): PedidoConectar | null {
  const c = (corpo ?? {}) as Record<string, unknown>;
  const nota = c.nota as { texto?: unknown } | undefined;
  const ficha = nota?.texto;
  if (!textoValido(ficha, MAX_FICHA)) return null;

  if (c.tarefa === "conceitos") {
    const nomes = c.nomes ?? [];
    if (!Array.isArray(nomes) || nomes.length > MAX_NOMES) return null;
    if (!nomes.every((n) => textoValido(n, MAX_NOME))) return null;
    return {
      tarefa: "conceitos",
      total: 0,
      mensagem: JSON.stringify({ ficha, nomes_existentes: nomes }),
    };
  }

  if (c.tarefa === "relacoes") {
    const candidatas = c.candidatas;
    if (!Array.isArray(candidatas) || !candidatas.length || candidatas.length > MAX_CANDIDATAS) return null;
    const vistas = new Set<number>();
    const limpas: { n: number; texto: string }[] = [];
    for (const item of candidatas as { n?: unknown; texto?: unknown }[]) {
      const n = item?.n;
      if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > MAX_CANDIDATAS || vistas.has(n)) return null;
      if (!textoValido(item.texto, MAX_CANDIDATA)) return null;
      vistas.add(n);
      limpas.push({ n, texto: item.texto });
    }
    return {
      tarefa: "relacoes",
      total: limpas.length,
      mensagem: JSON.stringify({ ficha_nova: ficha, candidatas: limpas }),
    };
  }

  if (c.tarefa === "sugerir_cards") {
    const conceito = c.conceito ?? "";
    if (typeof conceito !== "string" || conceito.length > MAX_NOME) return null;
    const frentes = c.frentes ?? [];
    if (!Array.isArray(frentes) || frentes.length > MAX_FRENTES) return null;
    if (!frentes.every((f) => textoValido(f, MAX_FRENTE_EXISTENTE))) return null;
    return {
      tarefa: "sugerir_cards",
      total: 0,
      ficha,
      mensagem: JSON.stringify({ ficha, conceito, frentes_existentes: frentes }),
    };
  }

  if (c.tarefa === "complementos") {
    if (ficha.length > MAX_TEXTO_COMPLEMENTO) return null;
    const relacionadas = c.relacionadas ?? [];
    if (!Array.isArray(relacionadas) || relacionadas.length > MAX_RELACIONADAS) return null;
    if (!relacionadas.every((t) => textoValido(t, MAX_TEXTO_COMPLEMENTO))) return null;
    return { tarefa: "complementos", total: 0, ficha, mensagem: JSON.stringify({ ficha, relacionadas }) };
  }

  return null;
}

function extrairJson(texto: string): Record<string, unknown> | null {
  const semRaciocinio = texto.replace(/<think>[\s\S]*?<\/think>/gi, "");
  const inicio = semRaciocinio.indexOf("{");
  const fim = semRaciocinio.lastIndexOf("}");
  if (inicio < 0 || fim <= inicio) return null;
  try {
    const valor = JSON.parse(semRaciocinio.slice(inicio, fim + 1));
    return valor && typeof valor === "object" ? (valor as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function listaDeNomes(v: unknown, max: number): string[] | null {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > max || !v.every((n) => textoValido(n, MAX_NOME))) return null;
  return (v as string[]).map((n) => n.trim());
}

/** null = saída inválida: nada é aproveitado. */
export function lerConceitos(texto: string): ConceitoIa[] | null {
  const lista = extrairJson(texto)?.conceitos;
  if (!Array.isArray(lista) || lista.length > 5) return null;
  const saida: ConceitoIa[] = [];
  for (const item of lista as Record<string, unknown>[]) {
    const nome = item?.nome;
    if (!textoValido(nome, MAX_NOME)) return null;
    const sinonimos = listaDeNomes(item.sinonimos, 5);
    const amplos = listaDeNomes(item.amplos, 3);
    if (!sinonimos || !amplos) return null;
    saida.push({ nome: nome.trim(), sinonimos, amplos });
  }
  return saida;
}

/** Só aceita números enviados e tipos da lista. */
export function lerRelacoes(texto: string, total: number): RelacaoIa[] | null {
  const lista = extrairJson(texto)?.relacoes;
  if (!Array.isArray(lista) || lista.length > total) return null;
  const vistas = new Set<number>();
  const saida: RelacaoIa[] = [];
  for (const item of lista as Record<string, unknown>[]) {
    const { n, tipo, sentido, confianca, justificativa } = item ?? ({} as Record<string, unknown>);
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > total || vistas.has(n)) return null;
    if (!TIPOS_RELACAO.includes(tipo as TipoRelacaoIa)) return null;
    if (sentido !== undefined && sentido !== "nova_para_candidata" && sentido !== "candidata_para_nova") return null;
    if (typeof confianca !== "number" || !(confianca >= 0 && confianca <= 1)) return null;
    if (justificativa !== undefined && (typeof justificativa !== "string" || justificativa.length > 200)) return null;
    vistas.add(n);
    saida.push({
      n,
      tipo: tipo as TipoRelacaoIa,
      sentido: (sentido as SentidoIa) ?? "nova_para_candidata",
      confianca,
      justificativa: typeof justificativa === "string" ? justificativa.trim() : "",
    });
  }
  return saida;
}

const LACUNA =
  /^(faltou|falta) (registrar|explicar|anotar|dizer|mencionar|indicar|definir|relacionar|comparar|detalhar|descrever|citar) (o|a|os|as|qual|quais|como|por que|porquê|quando|onde)(?=\s)/i;
const AFIRMA = /(^|\s)(é|são)(?=\s)/i;
const CONDUTA = /(^|[^\p{L}])(deve|devem|deveria|recomenda\p{L}*|recomendad\p{L}*|prescrev\p{L}*|administr\p{L}*|tome|use)(?![\p{L}])/iu;
const LEI = /(^|[^\p{L}])(lei|leis|decreto|artigo|art\.|portaria|resolução|súmula)(?![\p{L}])/iu;

const comNumero = (texto: string): string[] => texto.toLowerCase().match(/[\p{L}\p{N}]*\p{N}[\p{L}\p{N}]*/gu) ?? [];

/** Só pergunta ou lacuna, uma frase, sem número ou lei que não esteja na própria ficha. */
function itemAceito(item: string, ficha: string): boolean {
  const pergunta = item.endsWith("?");
  if (!pergunta && !(LACUNA.test(item) && !AFIRMA.test(item))) return false;
  if (/[.!?]\s|\n/.test(item.replace(/art\. /gi, "art "))) return false;
  if (CONDUTA.test(item)) return false;
  const daFicha = new Set(comNumero(ficha));
  if (!comNumero(item).every((n) => daFicha.has(n))) return false;
  const lei = item.match(LEI)?.[2];
  return !lei || ficha.toLowerCase().includes(lei.toLowerCase());
}

/** null = saída inválida: nada é aproveitado. */
export function lerComplementos(texto: string, ficha: string): string[] | null {
  const lista = extrairJson(texto)?.itens;
  if (!Array.isArray(lista) || lista.length > MAX_ITENS) return null;
  const saida: string[] = [];
  for (const item of lista) {
    if (!textoValido(item, MAX_ITEM)) return null;
    const limpo = item.trim();
    if (!itemAceito(limpo, ficha)) return null;
    saida.push(limpo);
  }
  return saida;
}

/**
 * null = saída inválida: nada é aproveitado.
 * Um card com número que não está na ficha é descartado sozinho.
 */
export function lerSugestoes(texto: string, ficha: string): CardSugerido[] | null {
  const lista = extrairJson(texto)?.cards;
  if (!Array.isArray(lista) || lista.length > MAX_ITENS) return null;
  const daFicha = new Set(comNumero(ficha));
  const saida: CardSugerido[] = [];
  for (const item of lista as Record<string, unknown>[]) {
    const { frente, verso } = item ?? ({} as Record<string, unknown>);
    if (!textoValido(frente, MAX_FRENTE) || !textoValido(verso, MAX_VERSO)) return null;
    if (!comNumero(`${frente} ${verso}`).every((n) => daFicha.has(n))) continue;
    saida.push({ frente: frente.trim(), verso: verso.trim() });
  }
  return saida;
}
