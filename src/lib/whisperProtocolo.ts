// src/lib/whisperProtocolo.ts
//
// Constantes e mensagens trocadas entre a página e o worker do Whisper.

/**
 * Modelo de voz. "base" é um bom equilíbrio entre tamanho (~80 MB quantizado) e
 * qualidade em português. Para mais precisão com termos técnicos, troque por
 * "Xenova/whisper-small" (bem melhor, mas ~250 MB e mais lento em celular).
 */
export const MODELO_WHISPER = "Xenova/whisper-base";

/** Versão fixa da biblioteca carregada do CDN (evita mudanças inesperadas). */
export const VERSAO_TRANSFORMERS = "4.3.2";
export const URL_TRANSFORMERS = `https://cdn.jsdelivr.net/npm/@huggingface/transformers@${VERSAO_TRANSFORMERS}`;

export type MensagemParaWorker =
  | { tipo: "carregar"; modelo: string }
  | { tipo: "transcrever"; id: number; audio: Float32Array; idioma: string };

export type MensagemDoWorker =
  | { tipo: "progresso"; percentual: number }
  | { tipo: "pronto" }
  | { tipo: "resultado"; id: number; texto: string }
  | { tipo: "erro"; id?: number; mensagem: string };
