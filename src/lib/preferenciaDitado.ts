// src/lib/preferenciaDitado.ts
//
// Preferência do tipo de ditado, guardada no aparelho e compartilhada entre todos os
// botões de microfone abertos ao mesmo tempo.
//   "aovivo"   -> texto aparece enquanto fala; pontuação por comando de voz (padrão)
//   "pontuado" -> grava, e ao parar o Whisper (no aparelho) devolve o texto já pontuado

import { useSyncExternalStore } from "react";

export type ModoDitado = "aovivo" | "pontuado";

const CHAVE = "revisaflash:modo-ditado";
const ouvintes = new Set<() => void>();

// Só usado se o localStorage estiver bloqueado (ex.: modo privado de alguns navegadores).
let semArmazenamento = false;
let modoEmMemoria: ModoDitado = "aovivo";

export function lerModoDitado(): ModoDitado {
  if (semArmazenamento) return modoEmMemoria;
  try {
    return window.localStorage.getItem(CHAVE) === "pontuado" ? "pontuado" : "aovivo";
  } catch {
    semArmazenamento = true;
    return modoEmMemoria;
  }
}

export function salvarModoDitado(modo: ModoDitado): void {
  modoEmMemoria = modo;
  if (!semArmazenamento) {
    try {
      window.localStorage.setItem(CHAVE, modo);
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

export function useModoDitado(): [ModoDitado, (modo: ModoDitado) => void] {
  const modo = useSyncExternalStore(assinar, lerModoDitado, () => "aovivo" as ModoDitado);
  return [modo, salvarModoDitado];
}
