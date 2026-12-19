// src/lib/ferramentaCaneta.ts
//
// Ferramenta da caneta (lápis / marca-texto / borracha) e os atalhos dos botões da mesa,
// compartilhados pelas questões (QuadroCaneta) e pelo leitor de PDF (PdfViewer).
// Assim os dois se comportam igual:
//  - botão 1 da mesa (padrão C): um toque = lápis (com o lápis já ligado, desliga),
//    dois toques rápidos = marca-texto;
//  - botão 2 da mesa (padrão E): borracha; apertando de novo, volta para a ferramenta de antes;
//  - X também alterna a borracha e M liga/desliga o marca-texto (funcionam sem gravar nada).
// Há um único ouvinte de teclado, ligado enquanto houver alguma tela usando a ferramenta.

import { useCallback, useSyncExternalStore } from 'react';
import type { FerramentaCaneta } from '@/components/CamadaCaneta';
import { comboDoEvento, estaGravandoAtalho, lerAtalhosMesa } from '@/lib/atalhosMesa';

export interface EstadoCaneta {
  ferramenta: FerramentaCaneta | null;
  /** Ferramenta usada antes da borracha (apertar a borracha de novo volta para ela). */
  anterior: FerramentaCaneta | null;
  cor: string;
  grossura: number;
  endireitar: boolean;
  suavizar: boolean;
}

let estado: EstadoCaneta = {
  ferramenta: null,
  anterior: null,
  cor: 'blue',
  grossura: 1,
  endireitar: true,
  suavizar: true,
};
const ouvintes = new Set<() => void>();

export const lerEstadoCaneta = () => estado;

export const mudarCaneta = (parte: Partial<EstadoCaneta>) => {
  if (parte.ferramenta === 'borracha' && estado.ferramenta !== 'borracha') {
    parte = { ...parte, anterior: estado.ferramenta ?? 'caneta' };
  }
  estado = { ...estado, ...parte };
  ouvintes.forEach((avisar) => avisar());
};

export const alternarFerramenta = (f: FerramentaCaneta) =>
  mudarCaneta({ ferramenta: estado.ferramenta === f ? null : f });

// Botão 1 da mesa: um toque = lápis (com o lápis já ligado, desliga); dois toques rápidos = marca-texto
let ultimoToqueBotao1 = -Infinity;
export const acaoBotao1 = (instante: number) => {
  if (instante - ultimoToqueBotao1 <= lerAtalhosMesa().janelaMs) {
    ultimoToqueBotao1 = -Infinity; // o próximo toque começa de novo
    mudarCaneta({ ferramenta: 'marca' });
  } else {
    ultimoToqueBotao1 = instante;
    mudarCaneta({ ferramenta: estado.ferramenta === 'caneta' ? null : 'caneta' });
  }
};

// Botão 2 da mesa: borracha; apertando de novo, volta para a ferramenta de antes
export const acaoBotao2 = () =>
  mudarCaneta({ ferramenta: estado.ferramenta === 'borracha' ? (estado.anterior ?? 'caneta') : 'borracha' });

/** Executa a ação interrompendo o evento (senão C e E também marcariam a alternativa, por exemplo). */
export type Trata = (acao: () => void) => void;
/** Teclas extras de uma tela. Devolve true se tratou a tecla. */
export type TeclaExtra = (ev: KeyboardEvent, tecla: string, trata: Trata) => boolean;

const extrasAntes = new Set<TeclaExtra>(); // antes das teclas gravadas (ex.: Ctrl+Z)
const extrasDepois = new Set<TeclaExtra>(); // depois delas (ex.: T)

/** Uma tela registra suas teclas extras enquanto estiver montada. Devolve a função que desfaz. */
export function registrarTeclasExtras(extras: { antes?: TeclaExtra; depois?: TeclaExtra }) {
  if (extras.antes) extrasAntes.add(extras.antes);
  if (extras.depois) extrasDepois.add(extras.depois);
  return () => {
    if (extras.antes) extrasAntes.delete(extras.antes);
    if (extras.depois) extrasDepois.delete(extras.depois);
  };
}

const aoTeclar = (ev: KeyboardEvent) => {
  if (estaGravandoAtalho()) return; // o painel "Botões da mesa" está esperando uma tecla
  if ((ev.target as HTMLElement).closest?.('input, textarea, select, [contenteditable="true"]')) return;
  const tecla = ev.key.toLowerCase();

  const trata: Trata = (acao) => {
    ev.preventDefault();
    ev.stopPropagation();
    acao();
  };

  for (const extra of extrasAntes) if (extra(ev, tecla, trata)) return;

  // Teclas que a pessoa gravou para os botões da caneta (podem ter Ctrl/Shift/Alt)
  const combo = comboDoEvento(ev);
  if (!combo) return;
  const { botao1, botao2 } = lerAtalhosMesa();
  if (combo === botao1) {
    if (!ev.repeat) trata(() => acaoBotao1(ev.timeStamp));
    else ev.preventDefault();
    return;
  }
  if (combo === botao2) {
    if (!ev.repeat) trata(acaoBotao2);
    else ev.preventDefault();
    return;
  }

  if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.repeat) return; // não rouba Ctrl+C etc.
  for (const extra of extrasDepois) if (extra(ev, tecla, trata)) return;

  // C = botão 1, E e X = botão 2, M = marca-texto (funcionam mesmo sem gravar nada)
  if (tecla === 'c') return trata(() => acaoBotao1(ev.timeStamp));
  if (tecla === 'e' || tecla === 'x') return trata(acaoBotao2);
  if (tecla === 'm') return trata(() => alternarFerramenta('marca'));
};

export function assinarCaneta(avisar: () => void) {
  if (ouvintes.size === 0) window.addEventListener('keydown', aoTeclar, true);
  ouvintes.add(avisar);
  return () => {
    ouvintes.delete(avisar);
    if (ouvintes.size === 0) {
      window.removeEventListener('keydown', aoTeclar, true);
      estado = { ...estado, ferramenta: null };
    }
  };
}

/**
 * Estado da caneta numa tela. Com `ativo = false` a tela não liga o ouvinte de teclado
 * (ex.: PDF ainda sem arquivo) e a ferramenta fica sempre desligada.
 */
export function useCaneta(ativo = true): EstadoCaneta {
  const assinar = useCallback(
    (avisar: () => void) => (ativo ? assinarCaneta(avisar) : () => {}),
    [ativo]
  );
  const atual = useSyncExternalStore(assinar, lerEstadoCaneta, lerEstadoCaneta);
  return ativo ? atual : { ...atual, ferramenta: null };
}
