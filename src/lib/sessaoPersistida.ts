// src/lib/sessaoPersistida.ts
//
// Guarda no aparelho (localStorage) o ponto em que a usuária parou, para a
// tela poder voltar exatamente ali se for recriada: internet que caiu e voltou,
// aba recarregada, app fechado pelo sistema.
//
// Tudo aqui é "melhor esforço": se o localStorage estiver cheio, bloqueado ou
// corrompido, as funções não lançam erro (apenas não guardam / não devolvem).
import type { QuestaoBanco } from "@/services/bancoQuestoesService";
import type { EscolhasFiltro } from "@/utils/filtroBanco";

const PREFIXO = "rf_sessao_v1";
/** Depois disto a sessão guardada é descartada (7 dias). */
export const VALIDADE_SESSAO_MS = 7 * 24 * 60 * 60 * 1000;

interface Envelope<T> {
  em: number;
  dados: T;
}

function ler<T>(chave: string): T | null {
  try {
    const bruto = localStorage.getItem(chave);
    if (!bruto) return null;
    const env = JSON.parse(bruto) as Envelope<T>;
    if (!env || typeof env.em !== "number" || Date.now() - env.em > VALIDADE_SESSAO_MS) {
      localStorage.removeItem(chave);
      return null;
    }
    return env.dados ?? null;
  } catch {
    return null;
  }
}

function gravar<T>(chave: string, dados: T): boolean {
  try {
    const env: Envelope<T> = { em: Date.now(), dados };
    localStorage.setItem(chave, JSON.stringify(env));
    return true;
  } catch {
    return false;
  }
}

function apagar(chave: string): void {
  try {
    localStorage.removeItem(chave);
  } catch {
    /* ignore */
  }
}

// ============================================================
// BANCO DE QUESTÕES — filtros da tela
// ============================================================
export interface FiltroBancoSalvo {
  escolhas: EscolhasFiltro;
  tipo: string;
  busca: string;
  ocultarFeitas: boolean;
}

const chaveFiltroBanco = (userId: string) => `${PREFIXO}:banco_filtro:${userId}`;

export const lerFiltroBanco = (userId: string) => ler<FiltroBancoSalvo>(chaveFiltroBanco(userId));
export const gravarFiltroBanco = (userId: string, f: FiltroBancoSalvo) => gravar(chaveFiltroBanco(userId), f);
export const limparFiltroBanco = (userId: string) => apagar(chaveFiltroBanco(userId));

// ============================================================
// BANCO DE QUESTÕES — sessão de prática (as questões sorteadas + onde parou)
// ============================================================
/** Estado do player do banco: tudo que muda enquanto a pessoa responde. */
export interface EstadoPlayerBanco {
  idx: number;
  /** Alternativa marcada mas ainda não confirmada. */
  selecionada: string | null;
  respostas: Record<string, string>;
  acertos: number;
  erros: number;
  erradas: { id: string; suaResposta: string; respostaCorreta: string }[];
  eliminadas: Record<number, string[]>;
  vistas: number[];
  tempoQuestao: number;
}

/** O que identifica a sessão: quais questões foram sorteadas (e em que ordem). */
export interface SessaoBanco {
  ids: string[];
  /** Cópia das questões completas, para abrir sem internet. Pode faltar se não coube. */
  questoes: QuestaoBanco[] | null;
  resumoFiltro: string;
  filtro: FiltroBancoSalvo;
  /** Posição inicial quando ainda não há estado do player. */
  inicio: number;
}

const chaveSessaoBanco = (userId: string) => `${PREFIXO}:banco_sessao:${userId}`;
const chaveEstadoBanco = (userId: string) => `${PREFIXO}:banco_estado:${userId}`;

/**
 * Guarda a sessão recém-aberta. As questões completas vão junto se couberem;
 * se não couberem, guardam-se só os ids (as questões também ficam no banco
 * local RxDB, de onde são lidas na volta).
 */
export function gravarSessaoBanco(userId: string, sessao: SessaoBanco): void {
  apagar(chaveEstadoBanco(userId));
  if (gravar(chaveSessaoBanco(userId), sessao)) return;
  gravar(chaveSessaoBanco(userId), { ...sessao, questoes: null });
}

export const lerSessaoBanco = (userId: string) => ler<SessaoBanco>(chaveSessaoBanco(userId));

export const gravarEstadoBanco = (userId: string, estado: EstadoPlayerBanco) =>
  gravar(chaveEstadoBanco(userId), estado);

export const lerEstadoBanco = (userId: string) => ler<EstadoPlayerBanco>(chaveEstadoBanco(userId));

export function limparSessaoBanco(userId: string): void {
  apagar(chaveSessaoBanco(userId));
  apagar(chaveEstadoBanco(userId));
}

// ============================================================
// LISTAS e SIMULADOS — questão atual (as respostas já ficam no banco local)
// ============================================================
export interface PosicaoPlayer {
  idx: number;
  /** Só Listas: alternativa marcada e ainda não confirmada, por número da questão. */
  selecionadas?: Record<number, string>;
  /** Só Listas: alternativas eliminadas por número da questão. */
  eliminadas?: Record<number, string[]>;
}

const chavePosicao = (tipo: "lista" | "simulado", userId: string, id: string) =>
  `${PREFIXO}:${tipo}:${userId}:${id}`;

export const lerPosicaoPlayer = (tipo: "lista" | "simulado", userId: string, id: string) =>
  ler<PosicaoPlayer>(chavePosicao(tipo, userId, id));

export const gravarPosicaoPlayer = (
  tipo: "lista" | "simulado",
  userId: string,
  id: string,
  p: PosicaoPlayer,
) => gravar(chavePosicao(tipo, userId, id), p);

export const limparPosicaoPlayer = (tipo: "lista" | "simulado", userId: string, id: string) =>
  apagar(chavePosicao(tipo, userId, id));
