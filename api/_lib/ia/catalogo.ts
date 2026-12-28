// api/_lib/ia/catalogo.ts

import type { ProvedorIa } from "./tipos.js";

export interface EntradaCatalogo {
  provedor: ProvedorIa;
  modelo: string;
  gratuito: boolean;
  ativo?: boolean;
}

export const CATALOGO_MODELOS: readonly EntradaCatalogo[] = [
  {
    provedor: "cloudflare",
    modelo: "@cf/google/gemma-4-26b-a4b-it",
    gratuito: true,
    ativo: true,
  },
  {
    provedor: "gemini",
    modelo: "gemini-3.1-flash-lite",
    gratuito: true,
    ativo: true,
  },
  {
    provedor: "gemini",
    modelo: "gemini-3.5-flash-lite",
    gratuito: true,
    ativo: true,
  },
  {
    provedor: "groq",
    modelo: "openai/gpt-oss-120b",
    gratuito: true,
    ativo: false,
  },
  {
    provedor: "openrouter",
    modelo: "google/gemma-2-9b-it:free",
    gratuito: true,
    ativo: false,
  },
  {
    provedor: "openrouter",
    modelo: "meta-llama/llama-3.1-8b-instruct:free",
    gratuito: true,
    ativo: false,
  },
] as const;

export function modeloPermitido(provedor: ProvedorIa, modelo: string): boolean {
  return CATALOGO_MODELOS.some(
    (m) => m.provedor === provedor && m.modelo === modelo && m.gratuito,
  );
}
