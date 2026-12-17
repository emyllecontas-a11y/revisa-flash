// src/lib/preferenciasQuestao.ts
//
// Preferências da tela de questões, salvas neste aparelho (localStorage):
//  - tamanho da letra (diminuir / padrão / aumentar)
//  - questões favoritas (com um resumo, para listar depois)
//
// Segue o mesmo padrão de lib/coresGrifo.ts: um valor único compartilhado,
// então todos os componentes que usam atualizam juntos.

import { useSyncExternalStore } from 'react';

/* ============================================================
 * Tamanho da letra
 * ============================================================ */

export const ESCALA_MIN = 0.8;
export const ESCALA_MAX = 1.8;
export const ESCALA_PASSO = 0.1;
export const ESCALA_PADRAO = 1;

const CHAVE_ESCALA = 'revisaflash_escala_fonte_questao';

let escala = ESCALA_PADRAO;
let escalaCarregada = false;
const ouvintesEscala = new Set<() => void>();

function limitarEscala(v: number): number {
  if (!Number.isFinite(v)) return ESCALA_PADRAO;
  return Math.min(ESCALA_MAX, Math.max(ESCALA_MIN, Math.round(v * 100) / 100));
}

function carregarEscala() {
  if (escalaCarregada || typeof window === 'undefined') return;
  escalaCarregada = true;
  try {
    const bruto = window.localStorage.getItem(CHAVE_ESCALA);
    if (bruto !== null) escala = limitarEscala(parseFloat(bruto));
  } catch {
    /* sem localStorage: usa o padrão */
  }
}

export function lerEscalaFonte(): number {
  carregarEscala();
  return escala;
}

export function definirEscalaFonte(valor: number) {
  carregarEscala();
  escala = limitarEscala(valor);
  try {
    window.localStorage.setItem(CHAVE_ESCALA, String(escala));
  } catch {
    /* vale só até fechar a página */
  }
  ouvintesEscala.forEach((avisar) => avisar());
}

export const aumentarFonte = () => definirEscalaFonte(lerEscalaFonte() + ESCALA_PASSO);
export const diminuirFonte = () => definirEscalaFonte(lerEscalaFonte() - ESCALA_PASSO);
export const restaurarFonte = () => definirEscalaFonte(ESCALA_PADRAO);

function aoMudarEscalaEmOutraAba(e: StorageEvent) {
  if (e.key !== CHAVE_ESCALA) return;
  escala = limitarEscala(parseFloat(e.newValue ?? ''));
  ouvintesEscala.forEach((avisar) => avisar());
}

function assinarEscala(avisar: () => void) {
  if (ouvintesEscala.size === 0 && typeof window !== 'undefined') {
    window.addEventListener('storage', aoMudarEscalaEmOutraAba);
  }
  ouvintesEscala.add(avisar);
  return () => {
    ouvintesEscala.delete(avisar);
    if (ouvintesEscala.size === 0 && typeof window !== 'undefined') {
      window.removeEventListener('storage', aoMudarEscalaEmOutraAba);
    }
  };
}

/** Escala atual da letra (0.8 a 1.8; 1 = padrão). */
export function useEscalaFonte(): number {
  return useSyncExternalStore(assinarEscala, lerEscalaFonte, () => ESCALA_PADRAO);
}

/* ============================================================
 * Questões favoritas
 * ============================================================ */

export interface QuestaoFavorita {
  /** Chave única, ex.: "banco:123", "lista:abc", "simulado:xyz". */
  id: string;
  /** Começo do enunciado, só para reconhecer a questão na lista. */
  resumo: string;
  area?: string | null;
  instituicao?: string | null;
  ano?: string | number | null;
  /** ISO de quando foi favoritada. */
  em: string;
}

const CHAVE_FAVORITAS = 'revisaflash_questoes_favoritas';
const VAZIO: QuestaoFavorita[] = [];

let favoritas: QuestaoFavorita[] = VAZIO;
let favoritasCarregadas = false;
const ouvintesFavoritas = new Set<() => void>();

function carregarFavoritas() {
  if (favoritasCarregadas || typeof window === 'undefined') return;
  favoritasCarregadas = true;
  try {
    const bruto = window.localStorage.getItem(CHAVE_FAVORITAS);
    if (!bruto) return;
    const lista = JSON.parse(bruto);
    if (Array.isArray(lista)) {
      favoritas = lista.filter((f) => f && typeof f.id === 'string');
    }
  } catch {
    /* dado corrompido: começa vazio */
  }
}

function gravarFavoritas(lista: QuestaoFavorita[]) {
  favoritas = lista;
  try {
    window.localStorage.setItem(CHAVE_FAVORITAS, JSON.stringify(lista));
  } catch {
    /* vale só até fechar a página */
  }
  ouvintesFavoritas.forEach((avisar) => avisar());
}

export function lerFavoritas(): QuestaoFavorita[] {
  carregarFavoritas();
  return favoritas;
}

export function ehFavorita(id: string): boolean {
  return lerFavoritas().some((f) => f.id === id);
}

/** Resume o enunciado (que pode ter HTML) em uma linha curta. */
export function resumirEnunciado(texto: string, max = 140): string {
  const limpo = (texto || '')
    .replace(/\[IMAGEM:[^\]]*\]/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return limpo.length > max ? `${limpo.slice(0, max).trimEnd()}…` : limpo;
}

/** Favorita se ainda não for; remove se já for. Devolve true se ficou favorita. */
export function alternarFavorita(dados: Omit<QuestaoFavorita, 'em'>): boolean {
  const atual = lerFavoritas();
  if (atual.some((f) => f.id === dados.id)) {
    gravarFavoritas(atual.filter((f) => f.id !== dados.id));
    return false;
  }
  gravarFavoritas([{ ...dados, em: new Date().toISOString() }, ...atual]);
  return true;
}

export function removerFavorita(id: string) {
  gravarFavoritas(lerFavoritas().filter((f) => f.id !== id));
}

function aoMudarFavoritasEmOutraAba(e: StorageEvent) {
  if (e.key !== CHAVE_FAVORITAS) return;
  favoritasCarregadas = false;
  favoritas = VAZIO;
  carregarFavoritas();
  ouvintesFavoritas.forEach((avisar) => avisar());
}

function assinarFavoritas(avisar: () => void) {
  if (ouvintesFavoritas.size === 0 && typeof window !== 'undefined') {
    window.addEventListener('storage', aoMudarFavoritasEmOutraAba);
  }
  ouvintesFavoritas.add(avisar);
  return () => {
    ouvintesFavoritas.delete(avisar);
    if (ouvintesFavoritas.size === 0 && typeof window !== 'undefined') {
      window.removeEventListener('storage', aoMudarFavoritasEmOutraAba);
    }
  };
}

/** Lista de favoritas (mais recentes primeiro). Atualiza em todo o app. */
export function useFavoritas(): QuestaoFavorita[] {
  return useSyncExternalStore(assinarFavoritas, lerFavoritas, () => VAZIO);
}
