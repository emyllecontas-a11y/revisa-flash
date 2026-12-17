// src/lib/coresGrifo.ts
//
// Paleta ÚNICA de cores neon + opacidade escolhida pela usuária.
// Usada pelos grifos das questões, pelos grifos / caneta / marca-texto dos PDFs
// e pelas caixas de texto do PDF — assim tudo fica padronizado.
//
// Os NOMES das cores (yellow, green, pink, blue, red) não mudam: são eles que
// ficam salvos no banco. Só o visual muda, então os grifos antigos ficam neon sozinhos.

import { useSyncExternalStore } from 'react';

export type ChaveCor = 'yellow' | 'green' | 'pink' | 'blue' | 'red';

export const CORES_NEON: Record<ChaveCor, { label: string; dot: string }> = {
  yellow: { label: 'Amarelo', dot: '#FFF200' },
  green: { label: 'Verde', dot: '#39FF14' },
  pink: { label: 'Rosa', dot: '#FF2EC4' },
  blue: { label: 'Azul', dot: '#00D5FF' },
  red: { label: 'Vermelho', dot: '#FF1E1E' },
};

/** Transforma '#RRGGBB' em 'rgba(r, g, b, alfa)'. */
export function corComOpacidade(hex: string, alfa: number): string {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alfa})`;
}

/** Versão mais escura de uma cor (fator 0 a 1; 0.75 = 25% mais escura). Usada em bordas. */
export function escurecerCor(hex: string, fator: number): string {
  const h = hex.replace('#', '');
  const canal = (i: number) =>
    Math.round(parseInt(h.slice(i, i + 2), 16) * fator)
      .toString(16)
      .padStart(2, '0');
  return `#${canal(0)}${canal(2)}${canal(4)}`;
}

/* ============================================================
 * Opacidade escolhida (fica salva neste aparelho, no localStorage)
 * ============================================================ */

export const OPACIDADE_MIN = 0.2;
export const OPACIDADE_MAX = 1;
export const OPACIDADE_PADRAO = 0.6;

const CHAVE_STORAGE = 'revisaflash_opacidade_grifo';

let atual = OPACIDADE_PADRAO;
let carregou = false;
const ouvintes = new Set<() => void>();

function limitar(v: number): number {
  if (!Number.isFinite(v)) return OPACIDADE_PADRAO;
  return Math.min(OPACIDADE_MAX, Math.max(OPACIDADE_MIN, Math.round(v * 100) / 100));
}

function carregar() {
  if (carregou || typeof window === 'undefined') return;
  carregou = true;
  try {
    const bruto = window.localStorage.getItem(CHAVE_STORAGE);
    if (bruto !== null) atual = limitar(parseFloat(bruto));
  } catch {
    /* sem localStorage: usa o padrão */
  }
}

export function lerOpacidadeGrifo(): number {
  carregar();
  return atual;
}

export function definirOpacidadeGrifo(valor: number) {
  carregar();
  atual = limitar(valor);
  try {
    window.localStorage.setItem(CHAVE_STORAGE, String(atual));
  } catch {
    /* sem localStorage: vale só até fechar a página */
  }
  ouvintes.forEach((avisar) => avisar());
}

// Se o app estiver aberto em duas abas, a outra aba acompanha a mudança
function aoMudarEmOutraAba(e: StorageEvent) {
  if (e.key !== CHAVE_STORAGE) return;
  atual = limitar(parseFloat(e.newValue ?? ''));
  ouvintes.forEach((avisar) => avisar());
}

function assinar(avisar: () => void) {
  if (ouvintes.size === 0 && typeof window !== 'undefined') {
    window.addEventListener('storage', aoMudarEmOutraAba);
  }
  ouvintes.add(avisar);
  return () => {
    ouvintes.delete(avisar);
    if (ouvintes.size === 0 && typeof window !== 'undefined') {
      window.removeEventListener('storage', aoMudarEmOutraAba);
    }
  };
}

/** Opacidade atual (0.2 a 1). Todos os componentes que usam atualizam juntos. */
export function useOpacidadeGrifo(): number {
  return useSyncExternalStore(assinar, lerOpacidadeGrifo, () => OPACIDADE_PADRAO);
}
