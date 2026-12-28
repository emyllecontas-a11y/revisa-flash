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
import { liberarDitadoAtivo, registrarDitadoAtivo } from "@/lib/ditadoAtivo";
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
  /**
   * Chamado quando a escuta terminou de verdade (a pessoa parou, ou o navegador
   * encerrou), já depois de chegarem os últimos trechos reconhecidos.
   * NÃO é chamado quando o ditado é abortado (campo mudou, modal fechou etc.).
   */
  onFim?: () => void;
  idioma?: string;
  /** "comando" ouve uma frase e para. */
  modo?: "continuo" | "comando";
  /** Processa a voz no próprio computador (Chrome com o pacote instalado). */
  local?: boolean;
  /** Continua ouvindo mesmo em silêncio longo, até a pessoa parar. */
  semLimiteDeSilencio?: boolean;
}

/** Quantas sessões seguidas sem fala (cerca de 5-8 s cada) até o ditado desistir sozinho. */
const MAX_SESSOES_SEM_FALA = 5;
/** Espera curta antes de reabrir a escuta quando o navegador a encerra sozinho. */
const REINICIO_MS = 30;

export function useDitadoVoz({ onTexto, onErro, onFim, idioma = "pt-BR", modo = "continuo", local = false, semLimiteDeSilencio = false }: OpcoesDitado) {
  const [ouvindo, setOuvindo] = useState(false);
  const [suportado, setSuportado] = useState(false);

  const recRef = useRef<ReconhecimentoLike | null>(null);
  const querOuvirRef = useRef(false); // o usuário ainda quer ditar (reinicia se a sessão cair)
  const finalAcumuladoRef = useRef(""); // finais de sessões anteriores (antes de reinícios)
  const finalSessaoRef = useRef(""); // finais da sessão em andamento
  const falhasRapidasRef = useRef(0);
  const parcialSessaoRef = useRef(""); // trecho ainda provisório da sessão (pode se perder se ela cair)
  const semFalaSeguidasRef = useRef(0); // sessões seguidas sem nenhuma fala (pausa longa)
  const errosRedeRef = useRef(0); // falhas de rede seguidas (passageiras)
  const timerRef = useRef<number | null>(null);
  const abrirSessaoRef = useRef<() => void>(() => {});

  const onTextoRef = useRef(onTexto);
  const onErroRef = useRef(onErro);
  const onFimRef = useRef(onFim);
  useEffect(() => {
    onTextoRef.current = onTexto;
    onErroRef.current = onErro;
    onFimRef.current = onFim;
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
    liberarDitadoAtivo(abortar);
    setOuvindo(false);
  }, []);

  abrirSessaoRef.current = () => {
    const Ctor = obterCtor();
    if (!Ctor) return;

    const rec = new Ctor();
    rec.lang = idioma;
    rec.interimResults = true;
    rec.continuous = modo !== "comando" && !ehAndroid();
    rec.maxAlternatives = 1;
    if (local) (rec as { processLocally?: boolean }).processLocally = true;
    finalSessaoRef.current = "";
    parcialSessaoRef.current = "";
    const inicio = Date.now();
    let teveResultado = false;
    let erroDeRedeNaSessao = false;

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
      semFalaSeguidasRef.current = 0;
      errosRedeRef.current = 0;
      const finaisDaSessao = finais.filter(Boolean).join(" ");
      finalSessaoRef.current = finaisDaSessao;
      parcialSessaoRef.current = parciais.filter(Boolean).join(" ");
      onTextoRef.current({
        final: juntarTranscricoes(finalAcumuladoRef.current, finaisDaSessao),
        parcial: parciais.filter(Boolean).join(" "),
      });
    };

    rec.onerror = (e) => {
      if (recRef.current !== rec) return;
      if (e.error === "aborted") return;
      // Pausa para pensar: o Chrome avisa "no-speech" depois de alguns segundos calado.
      // Não é erro de verdade: a sessão termina e o onend abaixo reabre a escuta.
      if (e.error === "no-speech") return;
      // Falha de rede passageira: tenta de novo (até 3 vezes seguidas) antes de desistir.
      if (modo !== "comando" && e.error === "network" && errosRedeRef.current < 3) {
        errosRedeRef.current += 1;
        erroDeRedeNaSessao = true;
        return;
      }
      // Qualquer outro erro (permissão, microfone...) encerra o ditado.
      querOuvirRef.current = false;
      onErroRef.current?.(mensagemErroDitado(e.error));
    };

    rec.onend = () => {
      if (recRef.current !== rec) return; // sessão antiga ou já abortada
      recRef.current = null;
      // Se a sessão caiu com um trecho ainda provisório, guarda esse trecho em vez de perdê-lo.
      // (Quando o navegador finaliza tudo normalmente, o parcial já está vazio: sem duplicar.)
      finalAcumuladoRef.current = juntarTranscricoes(
        juntarTranscricoes(finalAcumuladoRef.current, finalSessaoRef.current),
        parcialSessaoRef.current,
      );
      finalSessaoRef.current = "";
      parcialSessaoRef.current = "";
      if (finalAcumuladoRef.current) {
        onTextoRef.current({ final: finalAcumuladoRef.current, parcial: "" });
      }

      if (modo === "comando") querOuvirRef.current = false;

      if (querOuvirRef.current) {
        // O navegador encerrou sozinho (silêncio/tempo máximo): continua ouvindo.
        const durou = Date.now() - inicio;
        semFalaSeguidasRef.current = teveResultado ? 0 : semFalaSeguidasRef.current + 1;
        // Sessão curtíssima e muda = defeito no microfone; mas falha de rede não conta como defeito.
        falhasRapidasRef.current =
          durou < 700 && !teveResultado && !erroDeRedeNaSessao ? falhasRapidasRef.current + 1 : 0;

        // Muito tempo em silêncio (várias sessões seguidas sem fala): encerra de vez.
        if (!semLimiteDeSilencio && semFalaSeguidasRef.current >= MAX_SESSOES_SEM_FALA) {
          querOuvirRef.current = false;
          liberarDitadoAtivo(abortar);
          setOuvindo(false);
          onErroRef.current?.(mensagemErroDitado("no-speech"));
          onFimRef.current?.();
          return;
        }
        if (falhasRapidasRef.current >= 3) {
          querOuvirRef.current = false;
          liberarDitadoAtivo(abortar);
          setOuvindo(false);
          onErroRef.current?.(mensagemErroDitado("audio-capture"));
          return;
        }
        timerRef.current = window.setTimeout(
          () => {
            timerRef.current = null;
            if (!querOuvirRef.current) return;
            try {
              abrirSessaoRef.current();
            } catch {
              abortar();
              onErroRef.current?.(mensagemErroDitado("generico"));
            }
          },
          erroDeRedeNaSessao ? 700 : REINICIO_MS,
        );
        return;
      }

      liberarDitadoAtivo(abortar);
      setOuvindo(false);
      onFimRef.current?.();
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

    registrarDitadoAtivo(abortar); // fecha o ditado de outro campo (ao vivo ou pontuado), se houver
    abortar(); // limpa restos de uma sessão que ainda estava encerrando

    querOuvirRef.current = true;
    finalAcumuladoRef.current = "";
    falhasRapidasRef.current = 0;
    semFalaSeguidasRef.current = 0;
    errosRedeRef.current = 0;
    registrarDitadoAtivo(abortar);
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
