// src/workers/whisper.worker.ts
//
// Roda o Whisper (via transformers.js) dentro de um Web Worker, para não travar a tela.
// A biblioteca é carregada do CDN só quando o modo "pontuação automática" é usado
// pela primeira vez; o modelo fica guardado no cache do navegador depois do 1º download.

import { MODELO_WHISPER, URL_TRANSFORMERS } from "@/lib/whisperProtocolo";
import type { MensagemDoWorker, MensagemParaWorker } from "@/lib/whisperProtocolo";

type Transcritor = (
  audio: Float32Array,
  opcoes: Record<string, unknown>,
) => Promise<{ text: string } | { text: string }[]>;

interface EventoProgresso {
  status?: string;
  file?: string;
  loaded?: number;
  total?: number;
}

const ctx = self as unknown as {
  postMessage: (mensagem: MensagemDoWorker) => void;
  onmessage: ((e: MessageEvent<MensagemParaWorker>) => void) | null;
};

let transcritorPromise: Promise<Transcritor> | null = null;

function carregar(modelo: string = MODELO_WHISPER): Promise<Transcritor> {
  if (transcritorPromise) return transcritorPromise;

  const arquivos = new Map<string, { loaded: number; total: number }>();
  let ultimoPercentual = -1;

  const aoProgredir = (e: EventoProgresso) => {
    if (!e.file || typeof e.loaded !== "number" || typeof e.total !== "number") return;
    arquivos.set(e.file, { loaded: e.loaded, total: e.total });
    let carregado = 0;
    let total = 0;
    arquivos.forEach((a) => {
      carregado += a.loaded;
      total += a.total;
    });
    if (total <= 0) return;
    const percentual = Math.min(99, Math.floor((carregado / total) * 100));
    if (percentual !== ultimoPercentual) {
      ultimoPercentual = percentual;
      ctx.postMessage({ tipo: "progresso", percentual });
    }
  };

  transcritorPromise = (async () => {
    // import() de URL: o Vite não deve tentar empacotar isso.
    const lib = await import(/* @vite-ignore */ URL_TRANSFORMERS);
    lib.env.allowLocalModels = false; // modelos vêm do Hugging Face e ficam no cache do navegador
    const pipe = await lib.pipeline("automatic-speech-recognition", modelo, {
      device: "wasm",
      dtype: "q8",
      progress_callback: aoProgredir,
    });
    ctx.postMessage({ tipo: "pronto" });
    return pipe as Transcritor;
  })();

  // Se falhar (sem internet, por exemplo), permite tentar de novo na próxima vez.
  transcritorPromise.catch(() => {
    transcritorPromise = null;
  });
  return transcritorPromise;
}

ctx.onmessage = async (e) => {
  const msg = e.data;
  try {
    if (msg.tipo === "carregar") {
      await carregar(msg.modelo);
      return;
    }
    if (msg.tipo === "transcrever") {
      const transcritor = await carregar();
      const saida = await transcritor(msg.audio, {
        language: msg.idioma,
        task: "transcribe",
        chunk_length_s: 30,
        stride_length_s: 5,
      });
      const texto = Array.isArray(saida) ? saida.map((s) => s.text).join(" ") : saida.text;
      ctx.postMessage({ tipo: "resultado", id: msg.id, texto });
    }
  } catch (erro) {
    const mensagem = erro instanceof Error ? erro.message : String(erro);
    ctx.postMessage({
      tipo: "erro",
      id: msg.tipo === "transcrever" ? msg.id : undefined,
      mensagem,
    });
  }
};
