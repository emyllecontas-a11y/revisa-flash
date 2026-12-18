// src/lib/atalhosMesa.ts
//
// Atalhos da mesa digitalizadora (ou de qualquer teclado):
//  - Botão 1: um toque = lápis; dois toques rápidos = marca-texto
//  - Botão 2: borracha (aperta de novo para voltar à ferramenta anterior)
//
// O app da mesa manda uma tecla (ou combinação) para cada botão da caneta. Aqui a pessoa
// grava qual é a tecla de cada botão, e fica salvo neste aparelho (localStorage).

import { useSyncExternalStore } from 'react';

export interface AtalhosMesa {
  /** Combinação do botão 1, ex.: "c" ou "ctrl+shift+p". */
  botao1: string;
  /** Combinação do botão 2 (borracha). */
  botao2: string;
  /** Tempo máximo entre os dois toques do botão 1 para valer como "duplo toque". */
  janelaMs: number;
}

export const JANELA_MIN = 250;
export const JANELA_MAX = 800;
export const ATALHOS_PADRAO: AtalhosMesa = { botao1: 'c', botao2: 'e', janelaMs: 400 };

const CHAVE = 'revisaflash_atalhos_mesa';

let atual: AtalhosMesa = ATALHOS_PADRAO;
let carregado = false;
const ouvintes = new Set<() => void>();

function limpar(v: Partial<AtalhosMesa> | null | undefined): AtalhosMesa {
  const janela = Number(v?.janelaMs);
  return {
    botao1: typeof v?.botao1 === 'string' && v.botao1 ? v.botao1 : ATALHOS_PADRAO.botao1,
    botao2: typeof v?.botao2 === 'string' && v.botao2 ? v.botao2 : ATALHOS_PADRAO.botao2,
    janelaMs: Number.isFinite(janela)
      ? Math.min(JANELA_MAX, Math.max(JANELA_MIN, Math.round(janela)))
      : ATALHOS_PADRAO.janelaMs,
  };
}

function carregar() {
  if (carregado || typeof window === 'undefined') return;
  carregado = true;
  try {
    const bruto = window.localStorage.getItem(CHAVE);
    if (bruto) atual = limpar(JSON.parse(bruto));
  } catch {
    /* sem localStorage ou dado corrompido: usa o padrão */
  }
}

export function lerAtalhosMesa(): AtalhosMesa {
  carregar();
  return atual;
}

export function salvarAtalhosMesa(parte: Partial<AtalhosMesa>) {
  carregar();
  atual = limpar({ ...atual, ...parte });
  try {
    window.localStorage.setItem(CHAVE, JSON.stringify(atual));
  } catch {
    /* vale só até fechar a página */
  }
  ouvintes.forEach((f) => f());
}

export const restaurarAtalhosMesa = () => salvarAtalhosMesa(ATALHOS_PADRAO);

function aoMudarEmOutraAba(e: StorageEvent) {
  if (e.key !== CHAVE) return;
  try {
    atual = limpar(e.newValue ? JSON.parse(e.newValue) : null);
  } catch {
    atual = ATALHOS_PADRAO;
  }
  ouvintes.forEach((f) => f());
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

export function useAtalhosMesa(): AtalhosMesa {
  return useSyncExternalStore(assinar, lerAtalhosMesa, () => ATALHOS_PADRAO);
}

/* ------------------------------------------------------------
 * Combinações de teclas
 * ------------------------------------------------------------ */

const SO_MODIFICADORAS = new Set(['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'Dead', 'Unidentified', 'CapsLock']);

/** Texto padronizado da tecla apertada, ex.: "c", "ctrl+shift+p", "f13". null se for só uma modificadora. */
export function comboDoEvento(ev: KeyboardEvent): string | null {
  if (SO_MODIFICADORAS.has(ev.key)) return null;
  const tecla = ev.key === ' ' ? 'space' : ev.key.toLowerCase();
  const partes: string[] = [];
  if (ev.ctrlKey) partes.push('ctrl');
  if (ev.altKey) partes.push('alt');
  if (ev.shiftKey) partes.push('shift');
  if (ev.metaKey) partes.push('meta');
  partes.push(tecla);
  return partes.join('+');
}

const NOMES: Record<string, string> = {
  ctrl: 'Ctrl',
  alt: 'Alt',
  shift: 'Shift',
  meta: 'Win/Cmd',
  space: 'Espaço',
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
  arrowright: '→',
  enter: 'Enter',
  escape: 'Esc',
  tab: 'Tab',
  backspace: 'Backspace',
  delete: 'Delete',
};

/** Nome bonito para mostrar na tela: "ctrl+shift+p" vira "Ctrl + Shift + P". */
export function nomeDoCombo(combo: string): string {
  return combo
    .split('+')
    .map((p) => NOMES[p] ?? (p.length === 1 ? p.toUpperCase() : p.toUpperCase()))
    .join(' + ');
}

/* ------------------------------------------------------------
 * Gravação ("aperte o botão da caneta agora")
 * Enquanto grava, os outros atalhos ficam parados.
 * ------------------------------------------------------------ */
let gravando = false;
export const estaGravandoAtalho = () => gravando;
export const definirGravandoAtalho = (v: boolean) => {
  gravando = v;
};
