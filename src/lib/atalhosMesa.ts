// src/lib/atalhosMesa.ts
//
// Atalhos da mesa digitalizadora (ou de qualquer teclado):
//  - Botão 1: um toque = lápis; dois toques rápidos = marca-texto
//  - Botão 2: borracha (aperta de novo para voltar à ferramenta anterior)
//
// O programa da mesa (ex.: Wacom) manda uma tecla para cada botão da caneta. Já vem pronto:
// botão 1 = C, botão 2 = E. Quem quiser outras teclas grava no painel "Botões da mesa".
//
// Gravado NESTE aparelho na hora (rápido e funciona offline), separado por usuário.
// A sincronização entre aparelhos fica em services/atalhosMesaService.ts +
// hooks/useSincronizarAtalhosMesa.ts, que usam as funções "para a sincronização" no fim deste arquivo.

import { useSyncExternalStore } from 'react';

export interface AtalhosMesa {
  /** Combinação do botão 1, ex.: "c" ou "ctrl+shift+p". */
  botao1: string;
  /** Combinação do botão 2 (borracha). */
  botao2: string;
  /** Tempo máximo entre os dois toques do botão 1 para valer como "duplo toque". */
  janelaMs: number;
}

/** Os atalhos junto com a data da última alteração (decide quem vence ao sincronizar). */
export interface AtalhosComData {
  valor: AtalhosMesa;
  /** ISO. Vazio = nunca foi alterado pela pessoa (só o padrão). */
  em: string;
}

export const JANELA_MIN = 250;
export const JANELA_MAX = 800;
export const ATALHOS_PADRAO: AtalhosMesa = { botao1: 'c', botao2: 'e', janelaMs: 400 };

const PREFIXO = 'revisaflash_atalhos_mesa_v2_';
const LEGADO = 'revisaflash_atalhos_mesa'; // primeira versão: sem usuário e sem data

let usuario: string | null = null;
let carregadoPara: string | null = null; // sufixo da chave já carregada
let atual: AtalhosMesa = ATALHOS_PADRAO;
let alteradoEm = '';

const ouvintes = new Set<() => void>();
const ouvintesMudancaLocal = new Set<() => void>();
const sufixo = () => usuario ?? 'anon';

/** Garante valores válidos (usado também nos dados que vêm do Supabase). */
export function limparAtalhos(v: Partial<AtalhosMesa> | null | undefined): AtalhosMesa {
  const janela = Number(v?.janelaMs);
  return {
    botao1: typeof v?.botao1 === 'string' && v.botao1 ? v.botao1 : ATALHOS_PADRAO.botao1,
    botao2: typeof v?.botao2 === 'string' && v.botao2 ? v.botao2 : ATALHOS_PADRAO.botao2,
    janelaMs: Number.isFinite(janela)
      ? Math.min(JANELA_MAX, Math.max(JANELA_MIN, Math.round(janela)))
      : ATALHOS_PADRAO.janelaMs,
  };
}

const iguaisAoPadrao = (v: AtalhosMesa) =>
  v.botao1 === ATALHOS_PADRAO.botao1 && v.botao2 === ATALHOS_PADRAO.botao2 && v.janelaMs === ATALHOS_PADRAO.janelaMs;

function lerJson(chave: string): unknown {
  try {
    const bruto = window.localStorage.getItem(chave);
    return bruto ? JSON.parse(bruto) : null;
  } catch {
    return null;
  }
}

function gravar() {
  try {
    window.localStorage.setItem(PREFIXO + sufixo(), JSON.stringify({ valor: atual, em: alteradoEm }));
  } catch {
    /* sem localStorage: vale só até fechar a página */
  }
}

function carregar(forcar = false) {
  if (typeof window === 'undefined') return;
  if (!forcar && carregadoPara === sufixo()) return;
  carregadoPara = sufixo();
  const chave = PREFIXO + sufixo();

  // Migração da primeira versão (só para usuário identificado): se tinha mudado algo, vira alteração de agora
  if (usuario) {
    try {
      const legado = window.localStorage.getItem(LEGADO);
      if (legado !== null && window.localStorage.getItem(chave) === null) {
        const valor = limparAtalhos(JSON.parse(legado));
        window.localStorage.setItem(
          chave,
          JSON.stringify({ valor, em: iguaisAoPadrao(valor) ? '' : new Date().toISOString() }),
        );
        window.localStorage.removeItem(LEGADO);
      }
    } catch {
      /* ignora: começa do padrão */
    }
  }

  const salvo = lerJson(chave) as Partial<AtalhosComData> | null;
  atual = limparAtalhos(salvo?.valor);
  alteradoEm = typeof salvo?.em === 'string' ? salvo.em : '';
}

const avisar = () => ouvintes.forEach((f) => f());

/** Chamado quando o usuário entra, troca ou sai. Recarrega os atalhos dele. */
export function definirUsuarioAtalhos(id: string | null) {
  if (usuario === id && carregadoPara === sufixo()) return;
  usuario = id;
  carregar(true);
  avisar();
}

export function lerAtalhosMesa(): AtalhosMesa {
  carregar();
  return atual;
}

export function salvarAtalhosMesa(parte: Partial<AtalhosMesa>) {
  carregar();
  atual = limparAtalhos({ ...atual, ...parte });
  alteradoEm = new Date().toISOString();
  gravar();
  avisar();
  ouvintesMudancaLocal.forEach((f) => f());
}

export const restaurarAtalhosMesa = () => salvarAtalhosMesa(ATALHOS_PADRAO);

function aoMudarEmOutraAba(e: StorageEvent) {
  if (e.key !== PREFIXO + sufixo()) return;
  carregar(true);
  avisar();
}

function assinar(cb: () => void) {
  if (ouvintes.size === 0 && typeof window !== 'undefined') {
    window.addEventListener('storage', aoMudarEmOutraAba);
  }
  ouvintes.add(cb);
  return () => {
    ouvintes.delete(cb);
    if (ouvintes.size === 0 && typeof window !== 'undefined') {
      window.removeEventListener('storage', aoMudarEmOutraAba);
    }
  };
}

export function useAtalhosMesa(): AtalhosMesa {
  return useSyncExternalStore(assinar, lerAtalhosMesa, () => ATALHOS_PADRAO);
}

/* ============================================================
 * Para a sincronização com o Supabase (não usar nas telas)
 * ============================================================ */

export function lerUsuarioAtalhos(): string | null {
  return usuario;
}

export function lerAtalhosCompleto(): AtalhosComData {
  carregar();
  return { valor: atual, em: alteradoEm };
}

/** Aplica neste aparelho o que veio (ou foi decidido) na sincronização. Não dispara novo envio. */
export function aplicarAtalhosSincronizados(p: AtalhosComData) {
  carregar();
  atual = limparAtalhos(p.valor);
  alteradoEm = p.em;
  gravar();
  avisar();
}

/** Avisa quando a PESSOA muda os atalhos. Mudanças vindas da sincronização não avisam. */
export function aoMudarLocalAtalhos(cb: () => void): () => void {
  ouvintesMudancaLocal.add(cb);
  return () => {
    ouvintesMudancaLocal.delete(cb);
  };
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
    .map((p) => NOMES[p] ?? p.toUpperCase())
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
