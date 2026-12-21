// src/hooks/useDitadoPontuado.ts
//
// Ditado com pontuação automática: grava o áudio e, ao parar, o Whisper (rodando
// no próprio navegador, num Web Worker) devolve o texto já com vírgulas, pontos e
// maiúsculas. Sem servidor, sem chave de API e sem custo.
//
// - Na primeira vez baixa o modelo (~80 MB) e o navegador o guarda no cache.
// - O texto aparece só depois que a pessoa para de gravar.
// - O áudio nunca sai do aparelho (só o download do modelo usa a internet).

import { useCallback, useEffect, useRef, useState } from "react";
import { blobParaAudio16kMono, limparTextoWhisper, pareceSilencio } from "@/lib/audioWhisper";
import { liberarDitadoAtivo, registrarDitadoAtivo } from "@/lib/ditadoAtivo";
import { codigoErroMicrofone, mensagemErroDitado } from "@/lib/ditadoVoz";
import {
  MODELO_WHISPER,
  type MensagemDoWorker,
  type MensagemParaWorker,
} from "@/lib/whisperProtocolo";

export type EstadoPontuado = "parado" | "gravando" | "transcrevendo";

/** Para de gravar sozinho depois desse tempo (protege a memória do celular). */
export const LIMITE_GRAVACAO_MS = 120_000;
/** Descarrega o modelo da memória depois de tanto tempo sem uso. */
export const OCIOSO_MS = 5 * 60_000;

// ---------- Worker único para a página inteira ----------
let worker: Worker | null = null;
const ouvintesWorker = new Set<(m: MensagemDoWorker) => void>();
let proximoJob = 1;
let timerOcioso: number | null = null;

function emitir(m: MensagemDoWorker) {
  ouvintesWorker.forEach((fn) => fn(m));
}

function obterWorker(): Worker {
  if (timerOcioso !== null) {
    window.clearTimeout(timerOcioso);
    timerOcioso = null;
  }
  if (!worker) {
    const w = new Worker(new URL("../workers/whisper.worker.ts", import.meta.url), {
      type: "module",
    });
    w.onmessage = (e: MessageEvent<MensagemDoWorker>) => emitir(e.data);
    w.onerror = (e) => {
      // falha ao iniciar o worker (ex.: script bloqueado): zera para tentar de novo depois
      w.terminate();
      if (worker === w) worker = null;
      emitir({ tipo: "erro", mensagem: e.message || "worker" });
    };
    worker = w;
  }
  return worker;
}

function enviar(m: MensagemParaWorker, transferir: Transferable[] = []) {
  obterWorker().postMessage(m, transferir);
}

/** Agenda a liberação do modelo da memória quando ninguém está usando. */
function agendarLiberacaoOciosa() {
  if (timerOcioso !== null) window.clearTimeout(timerOcioso);
  timerOcioso = window.setTimeout(() => {
    timerOcioso = null;
    if (ouvintesWorker.size === 0 && worker) {
      worker.terminate();
      worker = null;
    }
  }, OCIOSO_MS);
}

export function pontuacaoAutomaticaSuportada(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof Worker !== "undefined" &&
    typeof MediaRecorder !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia
  );
}

interface OpcoesPontuado {
  /** Recebe o texto final, já pontuado. */
  onTexto: (texto: string) => void;
  /** Recebe uma mensagem pronta em português. */
  onErro?: (mensagem: string) => void;
  /** Percentual do download do modelo (0-99); `null` quando terminou ou não se aplica. */
  onProgresso?: (percentual: number | null) => void;
  /** Idioma do Whisper, em inglês (ex.: "portuguese"). */
  idioma?: string;
}

export function useDitadoPontuado({
  onTexto,
  onErro,
  onProgresso,
  idioma = "portuguese",
}: OpcoesPontuado) {
  const [estado, setEstadoState] = useState<EstadoPontuado>("parado");
  const [suportado, setSuportado] = useState(false);

  const estadoRef = useRef<EstadoPontuado>("parado");
  const sessaoRef = useRef(0); // muda a cada início/aborto; invalida o que ficou pendente
  const gravadorRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pedacosRef = useRef<Blob[]>([]);
  const timerLimiteRef = useRef<number | null>(null);
  const ouvinteRef = useRef<((m: MensagemDoWorker) => void) | null>(null);
  const jobRef = useRef(0);

  const onTextoRef = useRef(onTexto);
  const onErroRef = useRef(onErro);
  const onProgressoRef = useRef(onProgresso);
  useEffect(() => {
    onTextoRef.current = onTexto;
    onErroRef.current = onErro;
    onProgressoRef.current = onProgresso;
  });

  useEffect(() => {
    setSuportado(pontuacaoAutomaticaSuportada());
  }, []);

  const setEstado = (novo: EstadoPontuado) => {
    estadoRef.current = novo;
    setEstadoState(novo);
  };

  const liberarMicrofone = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  const limparTimerLimite = () => {
    if (timerLimiteRef.current !== null) {
      window.clearTimeout(timerLimiteRef.current);
      timerLimiteRef.current = null;
    }
  };

  const soltarOuvinte = () => {
    if (ouvinteRef.current) {
      ouvintesWorker.delete(ouvinteRef.current);
      ouvinteRef.current = null;
      agendarLiberacaoOciosa();
    }
  };

  /** Encerra tudo e descarta gravação e resultados pendentes. */
  const abortar = useCallback(() => {
    sessaoRef.current += 1;
    jobRef.current = 0;
    limparTimerLimite();
    const gravador = gravadorRef.current;
    gravadorRef.current = null;
    if (gravador && gravador.state !== "inactive") {
      gravador.onstop = null;
      try {
        gravador.stop();
      } catch {
        /* já estava parado */
      }
    }
    pedacosRef.current = [];
    liberarMicrofone();
    soltarOuvinte();
    liberarDitadoAtivo(abortar);
    onProgressoRef.current?.(null);
    setEstado("parado");
  }, []);

  const falhar = (codigo: string) => {
    abortar();
    onErroRef.current?.(mensagemErroDitado(codigo));
  };

  /** Depois que a gravação terminou: converte o áudio e manda para o Whisper. */
  const finalizar = async (sessao: number, tipoMime: string) => {
    limparTimerLimite();
    liberarMicrofone();
    gravadorRef.current = null;
    const blob = new Blob(pedacosRef.current, { type: tipoMime || "audio/webm" });
    pedacosRef.current = [];
    if (sessaoRef.current !== sessao) return;
    setEstado("transcrevendo");

    let audio: Float32Array;
    try {
      audio = await blobParaAudio16kMono(blob);
    } catch {
      if (sessaoRef.current === sessao) falhar("audio-falhou");
      return;
    }
    if (sessaoRef.current !== sessao) return;

    if (pareceSilencio(audio)) {
      falhar("no-speech");
      return;
    }

    const job = proximoJob++;
    jobRef.current = job;
    enviar({ tipo: "transcrever", id: job, audio, idioma }, [audio.buffer]);
  };

  const iniciar = useCallback(async (): Promise<boolean> => {
    if (!pontuacaoAutomaticaSuportada()) {
      onErroRef.current?.(mensagemErroDitado("nao-suportado-pontuado"));
      return false;
    }
    if (estadoRef.current !== "parado") return true;

    registrarDitadoAtivo(abortar);
    const sessao = ++sessaoRef.current;

    // Escuta o worker durante toda a sessão (progresso do download, resultado, erro).
    const ouvinte = (m: MensagemDoWorker) => {
      if (sessaoRef.current !== sessao) return;
      if (m.tipo === "progresso") {
        onProgressoRef.current?.(m.percentual);
      } else if (m.tipo === "pronto") {
        onProgressoRef.current?.(null);
      } else if (m.tipo === "resultado" && m.id === jobRef.current) {
        const texto = limparTextoWhisper(m.texto);
        if (!texto) {
          falhar("no-speech");
          return;
        }
        abortar(); // limpa e volta a "parado"
        onTextoRef.current(texto);
      } else if (m.tipo === "erro" && (m.id === undefined || m.id === jobRef.current)) {
        falhar("modelo-falhou");
      }
    };
    ouvinteRef.current = ouvinte;
    ouvintesWorker.add(ouvinte);

    // Começa a preparar o modelo já, enquanto a pessoa fala.
    try {
      enviar({ tipo: "carregar", modelo: MODELO_WHISPER });
    } catch {
      falhar("modelo-falhou");
      return false;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
    } catch (erro) {
      if (sessaoRef.current === sessao) falhar(codigoErroMicrofone(erro));
      return false;
    }
    if (sessaoRef.current !== sessao) {
      stream.getTracks().forEach((t) => t.stop()); // foi cancelado enquanto pedia permissão
      return false;
    }

    try {
      streamRef.current = stream;
      pedacosRef.current = [];
      const gravador = new MediaRecorder(stream);
      gravador.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) pedacosRef.current.push(e.data);
      };
      gravador.onstop = () => {
        void finalizar(sessao, gravador.mimeType);
      };
      gravador.start();
      gravadorRef.current = gravador;
      setEstado("gravando");
      timerLimiteRef.current = window.setTimeout(() => {
        if (gravadorRef.current?.state === "recording") parar();
      }, LIMITE_GRAVACAO_MS);
      return true;
    } catch {
      falhar("generico");
      return false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abortar, idioma]);

  /** Para de gravar e manda para transcrição. */
  const parar = useCallback(() => {
    limparTimerLimite();
    const gravador = gravadorRef.current;
    if (gravador && gravador.state === "recording") {
      setEstado("transcrevendo");
      gravador.stop(); // dispara onstop -> finalizar
    }
  }, []);

  // Ao desmontar (modal fechado, troca de tela) libera microfone e descarta pendências.
  useEffect(() => abortar, [abortar]);

  return {
    suportado,
    estado,
    gravando: estado === "gravando",
    processando: estado === "transcrevendo",
    iniciar,
    parar,
    abortar,
  };
}
