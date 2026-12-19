// src/hooks/useDitadoVoz.ts
//
// Ditado por voz usando a Web Speech API do navegador (SpeechRecognition).
// - Funciona em Chrome, Edge e Safari (inclusive celular). Firefox não suporta.
// - Exige HTTPS (ou localhost) e permissão de microfone.
// - No Chrome o áudio é processado nos servidores do Google, então precisa de internet.
//
// O hook só cuida do microfone e entrega o texto reconhecido. Quem decide onde
// o texto entra no campo é o componente BotaoDitado.

import { useCallback, useEffect, useRef, useState } from "react";
import { juntarTranscricoes, mensagemErroDitado } from "@/lib/ditadoVoz";

// ----- Tipos mínimos da Web Speech API (o lib.dom do TypeScript não inclui) -----
interface AlternativaLike {
  transcript: string;
}
interface ResultadoLike {
  readonly length: number;
  readonly isFinal: boolean;
  [indice: number]: AlternativaLike;
}
interface EventoResultadoLike {
  readonly results: { readonly length: number; [indice: number]: ResultadoLike };
}
interface EventoErroLike {
  readonly error: string;
}
interface ReconhecimentoLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: EventoResultadoLike) => void) | null;
  onerror: ((e: EventoErroLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type ReconhecimentoCtor = new () => ReconhecimentoLike;

function obterCtor(): ReconhecimentoCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: ReconhecimentoCtor;
    webkitSpeechRecognition?: ReconhecimentoCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** No Chrome do Android o modo contínuo repete palavras; lá usamos frase a frase + reinício. */
function ehAndroid(): boolean {
  return typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
}

export interface TextoDitado {
  /** Texto já confirmado pelo reconhecedor (acumulado desde que o ditado começou). */
  final: string;
  /** Trecho ainda em reconhecimento (pode mudar nos próximos instantes). */
  parcial: string;
}

interface OpcoesDitado {
  onTexto: (texto: TextoDitado) => void;
  /** Recebe uma mensagem pronta em português. */
  onErro?: (mensagem: string) => void;
  idioma?: string;
}

// Só um ditado ativo por vez na página (dois microfones abertos brigam entre si).
let abortarAtivoGlobal: (() => void) | null = null;

export function useDitadoVoz({ onTexto, onErro, idioma = "pt-BR" }: OpcoesDitado) {
  const [ouvindo, setOuvindo] = useState(false);
  const [suportado, setSuportado] = useState(false);

  const recRef = useRef<ReconhecimentoLike | null>(null);
  const querOuvirRef = useRef(false); // o usuário ainda quer ditar (reinicia se a sessão cair)
  const finalAcumuladoRef = useRef(""); // finais de sessões anteriores (antes de reinícios)
  const finalSessaoRef = useRef(""); // finais da sessão em andamento
  const falhasRapidasRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const abrirSessaoRef = useRef<() => void>(() => {});

  const onTextoRef = useRef(onTexto);
  const onErroRef = useRef(onErro);
  useEffect(() => {
    onTextoRef.current = onTexto;
    onErroRef.current = onErro;
  });

  // Detectado só depois de montar, para não divergir entre servidor (SSR) e navegador.
  useEffect(() => {
    setSuportado(obterCtor() !== null);
  }, []);

  const limparTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  /** Para tudo e descarta o que estava pendente (usado ao fechar modal, limpar campo, etc.). */
  const abortar = useCallback(() => {
    querOuvirRef.current = false;
    limparTimer();
    const rec = recRef.current;
    recRef.current = null; // eventos que ainda chegarem dessa sessão serão ignorados
    if (rec) {
      try {
        rec.abort();
      } catch {
        /* já estava parado */
      }
    }
    if (abortarAtivoGlobal === abortar) abortarAtivoGlobal = null;
    setOuvindo(false);
  }, []);

  abrirSessaoRef.current = () => {
    const Ctor = obterCtor();
    if (!Ctor) return;

    const rec = new Ctor();
    rec.lang = idioma;
    rec.interimResults = true;
    rec.continuous = !ehAndroid();
    rec.maxAlternatives = 1;
    finalSessaoRef.current = "";
    const inicio = Date.now();
    let teveResultado = false;

    rec.onresult = (e) => {
      if (recRef.current !== rec) return;
      const finais: string[] = [];
      const parciais: string[] = [];
      for (let i = 0; i < e.results.length; i++) {
        const resultado = e.results[i];
        const trecho = resultado[0]?.transcript ?? "";
        (resultado.isFinal ? finais : parciais).push(trecho.trim());
      }
      teveResultado = true;
      const finaisDaSessao = finais.filter(Boolean).join(" ");
      finalSessaoRef.current = finaisDaSessao;
      onTextoRef.current({
        final: juntarTranscricoes(finalAcumuladoRef.current, finaisDaSessao),
        parcial: parciais.filter(Boolean).join(" "),
      });
    };

    rec.onerror = (e) => {
      if (recRef.current !== rec) return;
      if (e.error === "aborted") return;
      // Qualquer erro real encerra o ditado (evita ficar reiniciando em loop).
      querOuvirRef.current = false;
      onErroRef.current?.(mensagemErroDitado(e.error));
    };

    rec.onend = () => {
      if (recRef.current !== rec) return; // sessão antiga ou já abortada
      recRef.current = null;
      finalAcumuladoRef.current = juntarTranscricoes(
        finalAcumuladoRef.current,
        finalSessaoRef.current,
      );
      finalSessaoRef.current = "";

      if (querOuvirRef.current) {
        // O navegador encerrou sozinho (silêncio/tempo máximo): continua ouvindo.
        const durou = Date.now() - inicio;
        falhasRapidasRef.current = durou < 700 && !teveResultado ? falhasRapidasRef.current + 1 : 0;
        if (falhasRapidasRef.current >= 3) {
          querOuvirRef.current = false;
          if (abortarAtivoGlobal === abortar) abortarAtivoGlobal = null;
          setOuvindo(false);
          onErroRef.current?.(mensagemErroDitado("audio-capture"));
          return;
        }
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          if (!querOuvirRef.current) return;
          try {
            abrirSessaoRef.current();
          } catch {
            abortar();
            onErroRef.current?.(mensagemErroDitado("generico"));
          }
        }, 150);
        return;
      }

      if (abortarAtivoGlobal === abortar) abortarAtivoGlobal = null;
      setOuvindo(false);
    };

    recRef.current = rec;
    rec.start();
  };

  /** Começa a ouvir. Retorna false se não deu para começar. */
  const iniciar = useCallback((): boolean => {
    if (!obterCtor()) {
      onErroRef.current?.(mensagemErroDitado("nao-suportado"));
      return false;
    }
    if (querOuvirRef.current) return true;

    abortarAtivoGlobal?.(); // fecha o ditado de outro campo, se houver
    abortar(); // limpa restos de uma sessão que ainda estava encerrando

    querOuvirRef.current = true;
    finalAcumuladoRef.current = "";
    falhasRapidasRef.current = 0;
    abortarAtivoGlobal = abortar;
    setOuvindo(true);
    try {
      abrirSessaoRef.current();
      return true;
    } catch {
      abortar();
      onErroRef.current?.(mensagemErroDitado("generico"));
      return false;
    }
  }, [abortar]);

  /** Para de ouvir, mas ainda entrega o que já foi falado e está sendo finalizado. */
  const parar = useCallback(() => {
    querOuvirRef.current = false;
    limparTimer();
    setOuvindo(false);
    try {
      recRef.current?.stop();
    } catch {
      /* já estava parado */
    }
  }, []);

  // Ao desmontar (fechar modal, trocar de tela) o microfone precisa ser liberado.
  useEffect(() => abortar, [abortar]);

  return { suportado, ouvindo, iniciar, parar, abortar };
}
