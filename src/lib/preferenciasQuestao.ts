// src/lib/preferenciasQuestao.ts
//
// Preferências da tela de questões:
//  - tamanho da letra (diminuir / padrão / aumentar)
//  - questões favoritas (com um resumo, para listar depois)
//
// Tudo é gravado NESTE aparelho na hora (rápido e funciona offline), separado por usuário.
// A sincronização com o Supabase fica em services/questaoPreferenciasService.ts +
// hooks/useSincronizarQuestoes.ts, que usam as funções "para a sincronização" no fim deste arquivo.

import { useSyncExternalStore } from 'react';
import type { PreferenciaEscala, QuestaoFavorita } from '@/lib/mesclarQuestoes';

export type { QuestaoFavorita } from '@/lib/mesclarQuestoes';

/* ============================================================
 * Estado e gravação (por usuário)
 * ============================================================ */

export const ESCALA_MIN = 0.8;
export const ESCALA_MAX = 1.8;
export const ESCALA_PASSO = 0.1;
export const ESCALA_PADRAO = 1;

const PREFIXO_ESCALA = 'revisaflash_escala_fonte_questao_v2_';
const PREFIXO_FAVORITAS = 'revisaflash_questoes_favoritas_v2_';
// Chaves da primeira versão (sem usuário): migradas para o primeiro usuário que entrar
const LEGADO_ESCALA = 'revisaflash_escala_fonte_questao';
const LEGADO_FAVORITAS = 'revisaflash_questoes_favoritas';

const VAZIO: QuestaoFavorita[] = [];

let usuario: string | null = null;
let carregadoPara: string | null = null; // sufixo da chave já carregada

let escala: PreferenciaEscala = { valor: ESCALA_PADRAO, em: '' };
let todas: QuestaoFavorita[] = VAZIO; // inclui as removidas (só para sincronizar)
let visiveis: QuestaoFavorita[] = VAZIO; // o que a tela mostra

const ouvintesEscala = new Set<() => void>();
const ouvintesFavoritas = new Set<() => void>();
const ouvintesMudancaLocal = new Set<() => void>();

const sufixo = () => usuario ?? 'anon';

function limitarEscala(v: number): number {
  if (!Number.isFinite(v)) return ESCALA_PADRAO;
  return Math.min(ESCALA_MAX, Math.max(ESCALA_MIN, Math.round(v * 100) / 100));
}

function recalcularVisiveis() {
  const lista = todas.filter((f) => !f.removida).sort((a, b) => (a.em < b.em ? 1 : a.em > b.em ? -1 : 0));
  visiveis = lista.length === 0 ? VAZIO : lista;
}

function lerJson(chave: string): unknown {
  try {
    const bruto = window.localStorage.getItem(chave);
    return bruto ? JSON.parse(bruto) : null;
  } catch {
    return null;
  }
}

function gravar(chave: string, valor: unknown) {
  try {
    window.localStorage.setItem(chave, JSON.stringify(valor));
  } catch {
    /* sem localStorage: vale só até fechar a página */
  }
}

function itemFavoritaValido(f: any): f is QuestaoFavorita {
  return f && typeof f.id === 'string';
}

function carregar(forcar = false) {
  if (typeof window === 'undefined') return;
  if (!forcar && carregadoPara === sufixo()) return;
  carregadoPara = sufixo();

  const chaveEsc = PREFIXO_ESCALA + sufixo();
  const chaveFav = PREFIXO_FAVORITAS + sufixo();

  // Migração da primeira versão (só para usuário identificado)
  if (usuario) {
    try {
      const legFav = window.localStorage.getItem(LEGADO_FAVORITAS);
      if (legFav && window.localStorage.getItem(chaveFav) === null) {
        const lista = JSON.parse(legFav);
        if (Array.isArray(lista)) {
          const migradas: QuestaoFavorita[] = lista.filter(itemFavoritaValido).map((f: any) => ({
            ...f,
            em: f.em || new Date().toISOString(),
            atualizadoEm: f.em || new Date().toISOString(),
            removida: false,
          }));
          gravar(chaveFav, migradas);
        }
        window.localStorage.removeItem(LEGADO_FAVORITAS);
      }
      const legEsc = window.localStorage.getItem(LEGADO_ESCALA);
      if (legEsc !== null && window.localStorage.getItem(chaveEsc) === null) {
        gravar(chaveEsc, { valor: limitarEscala(parseFloat(legEsc)), em: '' });
        window.localStorage.removeItem(LEGADO_ESCALA);
      }
    } catch {
      /* ignora: começa do zero */
    }
  }

  const e = lerJson(chaveEsc) as Partial<PreferenciaEscala> | null;
  escala =
    e && typeof e.valor === 'number'
      ? { valor: limitarEscala(e.valor), em: typeof e.em === 'string' ? e.em : '' }
      : { valor: ESCALA_PADRAO, em: '' };

  const f = lerJson(chaveFav);
  todas = Array.isArray(f) ? f.filter(itemFavoritaValido) : VAZIO;
  recalcularVisiveis();
}

const avisar = (ouvintes: Set<() => void>) => ouvintes.forEach((cb) => cb());
const avisarMudancaLocal = () => avisar(ouvintesMudancaLocal);

/** Chamado quando o usuário entra, troca ou sai. Recarrega as preferências dele. */
export function definirUsuarioQuestoes(id: string | null) {
  if (usuario === id && carregadoPara === sufixo()) return;
  usuario = id;
  carregar(true);
  avisar(ouvintesEscala);
  avisar(ouvintesFavoritas);
}

/* ============================================================
 * Tamanho da letra
 * ============================================================ */

export function lerEscalaFonte(): number {
  carregar();
  return escala.valor;
}

export function definirEscalaFonte(valor: number) {
  carregar();
  escala = { valor: limitarEscala(valor), em: new Date().toISOString() };
  gravar(PREFIXO_ESCALA + sufixo(), escala);
  avisar(ouvintesEscala);
  avisarMudancaLocal();
}

export const aumentarFonte = () => definirEscalaFonte(lerEscalaFonte() + ESCALA_PASSO);
export const diminuirFonte = () => definirEscalaFonte(lerEscalaFonte() - ESCALA_PASSO);
export const restaurarFonte = () => definirEscalaFonte(ESCALA_PADRAO);

function assinarEscala(cb: () => void) {
  ouvintesEscala.add(cb);
  return () => {
    ouvintesEscala.delete(cb);
  };
}

/** Escala atual da letra (0.8 a 1.8; 1 = padrão). */
export function useEscalaFonte(): number {
  return useSyncExternalStore(assinarEscala, lerEscalaFonte, () => ESCALA_PADRAO);
}

/* ============================================================
 * Questões favoritas
 * ============================================================ */

export function lerFavoritas(): QuestaoFavorita[] {
  carregar();
  return visiveis;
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

function gravarFavoritas(lista: QuestaoFavorita[]) {
  todas = lista;
  recalcularVisiveis();
  gravar(PREFIXO_FAVORITAS + sufixo(), todas);
  avisar(ouvintesFavoritas);
}

/** Favorita se ainda não for; remove se já for. Devolve true se ficou favorita. */
export function alternarFavorita(
  dados: Pick<QuestaoFavorita, 'id' | 'resumo' | 'area' | 'instituicao' | 'ano'>,
): boolean {
  carregar();
  const agora = new Date().toISOString();
  const existente = todas.find((f) => f.id === dados.id);

  let favoritou: boolean;
  let proxima: QuestaoFavorita[];
  if (existente && !existente.removida) {
    favoritou = false;
    proxima = todas.map((f) => (f.id === dados.id ? { ...f, removida: true, atualizadoEm: agora } : f));
  } else {
    favoritou = true;
    const nova: QuestaoFavorita = { ...dados, em: agora, atualizadoEm: agora, removida: false };
    proxima = existente ? todas.map((f) => (f.id === dados.id ? nova : f)) : [nova, ...todas];
  }
  gravarFavoritas(proxima);
  avisarMudancaLocal();
  return favoritou;
}

export function removerFavorita(id: string) {
  carregar();
  const existente = todas.find((f) => f.id === id);
  if (!existente || existente.removida) return;
  const agora = new Date().toISOString();
  gravarFavoritas(todas.map((f) => (f.id === id ? { ...f, removida: true, atualizadoEm: agora } : f)));
  avisarMudancaLocal();
}

function assinarFavoritas(cb: () => void) {
  ouvintesFavoritas.add(cb);
  return () => {
    ouvintesFavoritas.delete(cb);
  };
}

/** Lista de favoritas (mais recentes primeiro). Atualiza em todo o app. */
export function useFavoritas(): QuestaoFavorita[] {
  return useSyncExternalStore(assinarFavoritas, lerFavoritas, () => VAZIO);
}

/* ============================================================
 * Para a sincronização com o Supabase (não usar nas telas)
 * ============================================================ */

export function lerUsuarioQuestoes(): string | null {
  return usuario;
}

export function lerTodasFavoritas(): QuestaoFavorita[] {
  carregar();
  return todas;
}

export function lerEscalaCompleta(): PreferenciaEscala {
  carregar();
  return escala;
}

/** Aplica neste aparelho o que veio (ou foi decidido) na sincronização. Não dispara novo envio. */
export function aplicarFavoritasSincronizadas(itens: QuestaoFavorita[]) {
  if (itens.length === 0) return;
  carregar();
  const mapa = new Map(todas.map((f) => [f.id, f]));
  itens.forEach((f) => mapa.set(f.id, f));
  gravarFavoritas(Array.from(mapa.values()));
}

export function aplicarEscalaSincronizada(p: PreferenciaEscala) {
  carregar();
  escala = { valor: limitarEscala(p.valor), em: p.em };
  gravar(PREFIXO_ESCALA + sufixo(), escala);
  avisar(ouvintesEscala);
}

/** Avisa quando a PESSOA muda algo (favoritar, tamanho da letra). Mudanças vindas da sincronização não avisam. */
export function aoMudarLocalQuestoes(cb: () => void): () => void {
  ouvintesMudancaLocal.add(cb);
  return () => {
    ouvintesMudancaLocal.delete(cb);
  };
}

// Se o app estiver aberto em duas abas do mesmo navegador, a outra aba acompanha
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (!e.key) return;
    if (e.key === PREFIXO_ESCALA + sufixo() || e.key === PREFIXO_FAVORITAS + sufixo()) {
      carregar(true);
      avisar(ouvintesEscala);
      avisar(ouvintesFavoritas);
    }
  });
}
