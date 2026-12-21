// src/components/flashcards/BotaoDitado.tsx
//
// Botão de microfone para ditar texto dentro de um <textarea> controlado.
// O texto falado entra na posição do cursor (ou substitui o trecho selecionado)
// e fica no campo, editável como qualquer texto.
//
// Dois modos (o segundo botão, com a varinha, alterna entre eles):
//   - Ao vivo (padrão): o texto aparece enquanto você fala; pontuação por comando de voz.
//   - Pontuação automática: grava e, ao parar, o Whisper (no próprio aparelho) devolve
//     o texto já com vírgulas, pontos e maiúsculas. Sem servidor e sem custo.
//
// Uso:
//   <BotaoDitado textareaRef={ref} valor={texto} onChange={setTexto} />

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { Loader2, Mic, Square, Wand2 } from "lucide-react";
import { useDitadoPontuado } from "@/hooks/useDitadoPontuado";
import { useDitadoVoz, type TextoDitado } from "@/hooks/useDitadoVoz";
import { useToast } from "@/hooks/useToast";
import { juntarDitado } from "@/lib/ditadoVoz";
import { useModoDitado } from "@/lib/preferenciaDitado";

interface BotaoDitadoProps {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  /** Valor atual do campo (o mesmo que vai no `value` do textarea). */
  valor: string;
  onChange: (novoValor: string) => void;
  /** "barra": ícones pequenos dentro da .rfm-toolbar. "pilula": botões com texto. */
  variante?: "barra" | "pilula";
  disabled?: boolean;
}

export function BotaoDitado({
  textareaRef,
  valor,
  onChange,
  variante = "barra",
  disabled = false,
}: BotaoDitadoProps) {
  const toast = useToast();
  const [modo, definirModo] = useModoDitado();
  const [progresso, setProgresso] = useState<number | null>(null);
  const baseRef = useRef({ antes: "", depois: "" });
  const ultimoEscritoRef = useRef(valor);
  // O navegador pode informar o cursor na posição 0 em um campo que a pessoa nunca
  // tocou. Só respeitamos o cursor se ela realmente focou o campo; senão, acrescenta no fim.
  const campoFocadoRef = useRef(false);

  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    const marcar = () => {
      campoFocadoRef.current = true;
    };
    ta.addEventListener("focus", marcar);
    return () => ta.removeEventListener("focus", marcar);
  }, [textareaRef]);

  const posicionarCursor = useCallback(
    (texto: string, cursor: number) => {
      const ta = textareaRef.current;
      if (!ta) return;
      requestAnimationFrame(() => {
        try {
          ta.setSelectionRange(cursor, cursor);
        } catch {
          /* campo já saiu da tela */
        }
        if (cursor >= texto.length) ta.scrollTop = ta.scrollHeight;
      });
    },
    [textareaRef],
  );

  // ---------- modo ao vivo ----------
  const aoReceberTexto = useCallback(
    ({ final, parcial }: TextoDitado) => {
      const ditado = [final, parcial].filter(Boolean).join(" ");
      const { texto, cursor } = juntarDitado(baseRef.current.antes, ditado, baseRef.current.depois);
      ultimoEscritoRef.current = texto;
      onChange(texto);
      posicionarCursor(texto, cursor);
    },
    [onChange, posicionarCursor],
  );

  const aoVivo = useDitadoVoz({
    onTexto: aoReceberTexto,
    onErro: (mensagem) => toast.error(mensagem),
  });

  // ---------- modo com pontuação automática ----------
  const aoReceberPontuado = useCallback(
    (textoFalado: string) => {
      const { texto, cursor } = juntarDitado(
        baseRef.current.antes,
        textoFalado,
        baseRef.current.depois,
      );
      ultimoEscritoRef.current = texto;
      onChange(texto);
      posicionarCursor(texto, cursor);
    },
    [onChange, posicionarCursor],
  );

  const pontuado = useDitadoPontuado({
    onTexto: aoReceberPontuado,
    onErro: (mensagem) => toast.error(mensagem),
    onProgresso: setProgresso,
  });

  const modoPontuado = modo === "pontuado";
  const ouvindo = modoPontuado ? pontuado.gravando : aoVivo.ouvindo;
  const processando = modoPontuado && pontuado.processando;
  const ativo = ouvindo || processando;
  const suportado = modoPontuado ? pontuado.suportado : aoVivo.suportado;

  const abortarTudo = useCallback(() => {
    aoVivo.abortar();
    pontuado.abortar();
  }, [aoVivo, pontuado]);

  // Se o campo mudou por outro caminho (digitação, negrito/lista, formulário limpo
  // pelo "Salvar e criar outro"), o ditado para para não sobrescrever a mudança.
  useEffect(() => {
    if (ativo && valor !== ultimoEscritoRef.current) abortarTudo();
  }, [valor, ativo, abortarTudo]);

  const alternar = () => {
    if (disabled || processando) return;
    if (ouvindo) {
      if (modoPontuado) pontuado.parar();
      else aoVivo.parar();
      return;
    }
    const ta = textareaRef.current;
    const usarCursor = ta !== null && campoFocadoRef.current;
    const inicio = usarCursor ? ta.selectionStart : valor.length;
    const fim = usarCursor ? ta.selectionEnd : valor.length;
    baseRef.current = { antes: valor.slice(0, inicio), depois: valor.slice(fim) };
    ultimoEscritoRef.current = valor;
    if (modoPontuado) void pontuado.iniciar();
    else aoVivo.iniciar();
  };

  const alternarModo = () => {
    if (disabled) return;
    abortarTudo();
    setProgresso(null);
    definirModo(modoPontuado ? "aovivo" : "pontuado");
  };

  const baixando = progresso !== null;
  const rotulo = processando
    ? baixando
      ? `Baixando modelo de voz… ${progresso}%`
      : "Pontuando o texto…"
    : ouvindo
      ? "Parar ditado"
      : "Ditar por voz";
  const dica =
    !suportado && !ativo
      ? modoPontuado
        ? "A pontuação automática não funciona neste navegador"
        : "Ditado por voz não funciona neste navegador (use Chrome, Edge ou Safari)"
      : rotulo;
  const rotuloModo = modoPontuado
    ? "Pontuação automática ligada (toque para desligar)"
    : "Ligar pontuação automática (grava e pontua ao parar; baixa um modelo de voz na 1ª vez)";

  const icone = processando ? (
    <Loader2 className="h-3 w-3 animate-spin" />
  ) : ouvindo ? (
    <Square className="h-3 w-3 fill-current" />
  ) : (
    <Mic className="h-3 w-3" />
  );

  if (variante === "pilula") {
    const texto = processando
      ? baixando
        ? `Baixando modelo… ${progresso}%`
        : "Pontuando…"
      : ouvindo
        ? modoPontuado
          ? "Gravando… toque para parar"
          : "Ouvindo… toque para parar"
        : "Ditar";
    return (
      <span className="inline-flex items-center gap-1.5">
        <button
          type="button"
          onClick={alternarModo}
          disabled={disabled}
          aria-pressed={modoPontuado}
          aria-label={rotuloModo}
          title={rotuloModo}
          className={
            "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-40 " +
            (modoPontuado
              ? "border-primary bg-primary/10 text-primary"
              : "border-border bg-surface text-foreground/70 hover:bg-surface-2 hover:text-foreground")
          }
        >
          <Wand2 className="h-3 w-3" />
          Pontuar
        </button>
        <button
          type="button"
          onClick={alternar}
          disabled={disabled || processando}
          aria-pressed={ouvindo}
          aria-label={rotulo}
          title={dica}
          className={
            "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors disabled:opacity-60 " +
            (ouvindo
              ? "animate-pulse border-red-500 bg-red-500/10 text-red-500"
              : "border-border bg-surface text-foreground/70 hover:bg-surface-2 hover:text-foreground")
          }
        >
          {icone}
          {texto}
        </button>
      </span>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={alternarModo}
        disabled={disabled}
        aria-pressed={modoPontuado}
        aria-label={rotuloModo}
        title={rotuloModo}
        className={modoPontuado ? "rfm-mic-modo rfm-mic-modo--on" : "rfm-mic-modo"}
      >
        <Wand2 className="h-3 w-3" />
      </button>
      <button
        type="button"
        onClick={alternar}
        disabled={disabled || processando}
        aria-pressed={ouvindo}
        aria-label={rotulo}
        title={dica}
        className={ouvindo ? "rfm-mic rfm-mic--on" : "rfm-mic"}
      >
        {icone}
      </button>
    </>
  );
}
