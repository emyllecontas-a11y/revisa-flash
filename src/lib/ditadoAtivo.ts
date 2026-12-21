// src/lib/ditadoAtivo.ts
//
// Garante que só um ditado (de qualquer tipo, ao vivo ou com pontuação automática)
// esteja ativo por vez na página: dois microfones abertos brigam entre si.

let abortarAtivo: (() => void) | null = null;

/** Registra o ditado que está começando. Se havia outro ativo, ele é abortado. */
export function registrarDitadoAtivo(abortar: () => void): void {
  if (abortarAtivo && abortarAtivo !== abortar) abortarAtivo();
  abortarAtivo = abortar;
}

/** Remove o registro (só se ele ainda for o ativo). */
export function liberarDitadoAtivo(abortar: () => void): void {
  if (abortarAtivo === abortar) abortarAtivo = null;
}
