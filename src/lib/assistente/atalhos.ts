// Regras dos atalhos e de quando o assistente aparece. Funções puras.

export const ARIA_ASSISTENTE = 'Control+Shift+Space Alt+M';
export const ARIA_MICROFONE = 'Alt+M';

interface Tecla {
  code: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  repeat: boolean;
}

/** Alt+M sozinho. AltGr chega como Ctrl+Alt e fica de fora. */
export const ehAtalhoDoMicrofone = (e: Tecla) =>
  e.code === 'KeyM' && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.repeat;

/** Só no computador, com conta, e nunca com uma prova em andamento. */
export const assistenteDisponivel = (desktop: boolean, userId: string | null | undefined, bloqueios: number) =>
  desktop && !!userId && bloqueios === 0;
