// src/lib/preferenciaPontuacao.ts
//
// Preferência "pontuar com IA ao parar o ditado", guardada no aparelho e compartilhada
// entre todos os botões de microfone abertos ao mesmo tempo. Ligada por padrão.

import { useSyncExternalStore } from "react";

const CHAVE = "revisaflash:pontuar-ia";
const ouvintes = new Set<() => void>();

// Só usado se o localStorage estiver bloqueado (ex.: modo privado de alguns navegadores).
let semArmazenamento = false;
let valorEmMemoria = true;

export function lerPontuarComIA(): boolean {
  if (semArmazenamento) return valorEmMemoria;
  try {
    return window.localStorage.getItem(CHAVE) !== "0";
  } catch {
    semArmazenamento = true;
    return valorEmMemoria;
  }
}

export function salvarPontuarComIA(ligado: boolean): void {
  valorEmMemoria = ligado;
  if (!semArmazenamento) {
    try {
      window.localStorage.setItem(CHAVE, ligado ? "1" : "0");
    } catch {
      semArmazenamento = true;
    }
  }
  ouvintes.forEach((fn) => fn());
}

function assinar(fn: () => void): () => void {
  ouvintes.add(fn);
  const aoMudarEmOutraAba = (e: StorageEvent) => {
    if (e.key === CHAVE) fn();
  };
  window.addEventListener("storage", aoMudarEmOutraAba);
  return () => {
    ouvintes.delete(fn);
    window.removeEventListener("storage", aoMudarEmOutraAba);
  };
}

export function usePontuarComIA(): [boolean, (ligado: boolean) => void] {
  const ligado = useSyncExternalStore(assinar, lerPontuarComIA, () => true);
  return [ligado, salvarPontuarComIA];
}
