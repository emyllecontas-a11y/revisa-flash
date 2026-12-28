// api/_lib/ia/conectar.ts
//
// Regras das tarefas "conceitos" e "relacoes": o que entra, o que sai e por quais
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

export type TarefaConectar = "conceitos" | "relacoes";

export interface PedidoConectar {
  tarefa: TarefaConectar;
  mensagem: string;
  /** Quantidade de candidatas enviadas (0 em "conceitos"). */
  total: number;
}

const MAX_FICHA = 1500;
const MAX_CANDIDATA = 600;
const MAX_CANDIDATAS = 8;
const MAX_NOMES = 100;
const MAX_NOME = 80;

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
