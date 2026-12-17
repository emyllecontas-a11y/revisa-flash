// src/lib/modoFoco.ts
//
// "Tela cheia" das questões: entra em tela cheia do navegador (quando o aparelho deixa) e
// esconde o menu lateral, a barra de cima, a navegação de baixo e os cartões flutuantes,
// ficando só a questão e o que é dela. Quem decide o que some é o CSS (styles.css), que
// olha o atributo data-modo-foco no <html>.
//
// Segue o mesmo padrão de lib/preferenciasQuestao.ts: um valor único compartilhado.

import { useSyncExternalStore } from 'react';

let ativo = false;
let entrouNaTelaCheia = false;
let saidaAgendada: ReturnType<typeof setTimeout> | null = null;
let usos = 0;
const ouvintes = new Set<() => void>();

function avisar() {
  if (typeof document !== 'undefined') {
    if (ativo) document.documentElement.setAttribute('data-modo-foco', 'true');
    else document.documentElement.removeAttribute('data-modo-foco');
  }
  ouvintes.forEach((f) => f());
}

// Se a pessoa sair da tela cheia do navegador (Esc), sai do modo foco junto
function aoMudarTelaCheia() {
  if (typeof document === 'undefined') return;
  if (!document.fullscreenElement && entrouNaTelaCheia) {
    entrouNaTelaCheia = false;
    if (ativo) {
      ativo = false;
      avisar();
    }
  }
}

export function modoFocoAtivo(): boolean {
  return ativo;
}

/** Precisa ser chamado direto de um clique/toque (o navegador só libera a tela cheia assim). */
export function entrarModoFoco() {
  if (ativo || typeof document === 'undefined') return;
  ativo = true;
  avisar();
  const el = document.documentElement;
  if (!document.fullscreenElement && el.requestFullscreen) {
    el.requestFullscreen({ navigationUI: 'hide' })
      .then(() => {
        entrouNaTelaCheia = true;
      })
      .catch(() => {
        /* aparelho sem tela cheia (ex.: iPhone): o modo foco continua, só sem esconder o navegador */
      });
  }
}

export function sairModoFoco() {
  if (!ativo) return;
  ativo = false;
  avisar();
  if (typeof document !== 'undefined' && document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen().catch(() => {});
  }
  entrouNaTelaCheia = false;
}

export const alternarModoFoco = () => (ativo ? sairModoFoco() : entrarModoFoco());

function assinar(avisarMudanca: () => void) {
  if (ouvintes.size === 0 && typeof document !== 'undefined') {
    document.addEventListener('fullscreenchange', aoMudarTelaCheia);
  }
  ouvintes.add(avisarMudanca);
  return () => {
    ouvintes.delete(avisarMudanca);
    if (ouvintes.size === 0 && typeof document !== 'undefined') {
      document.removeEventListener('fullscreenchange', aoMudarTelaCheia);
    }
  };
}

/** true enquanto o modo foco (tela cheia das questões) está ligado. */
export function useModoFoco(): boolean {
  return useSyncExternalStore(assinar, modoFocoAtivo, () => false);
}

/**
 * Quem mostra questões chama isto ao montar. Quando a última tela de questões sai
 * (e não volta logo em seguida), o modo foco é desligado sozinho: a pessoa nunca
 * fica "presa" sem menu depois de sair das questões.
 */
export function registrarUsoModoFoco(): () => void {
  usos += 1;
  if (saidaAgendada) {
    clearTimeout(saidaAgendada);
    saidaAgendada = null;
  }
  return () => {
    usos -= 1;
    if (usos <= 0) {
      usos = 0;
      saidaAgendada = setTimeout(() => {
        saidaAgendada = null;
        if (usos === 0) sairModoFoco();
      }, 400);
    }
  };
}
