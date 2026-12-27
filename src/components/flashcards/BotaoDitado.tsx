// src/components/flashcards/BotaoDitado.tsx
//
// Botão de microfone para ditar texto dentro de um <textarea> controlado.
// O texto falado entra na posição do cursor (ou substitui o trecho selecionado),
// aparece enquanto você fala e fica no campo, editável como qualquer texto.
//
// A varinha (ligada por padrão) pontua o que foi ditado quando você para: o trecho vai
// para uma IA (Gemini, via /api/pontuar), que devolve as mesmas palavras com vírgulas,
// pontos e maiúsculas. Se a IA falhar ou mudar qualquer palavra, o texto fica como foi ditado.
//
// Uso:
//   <BotaoDitado textareaRef={ref} valor={texto} onChange={setTexto} />

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { Loader2, Mic, Square, Wand2 } from "lucide-react";
import { useDitadoVoz, type TextoDitado } from "@/hooks/useDitadoVoz";
import { useToast } from "@/hooks/useToast";
import { juntarDitado, posicaoDoEco } from "@/lib/ditadoVoz";
import { usePontuarComIA } from "@/lib/preferenciaPontuacao";
import { mensagemErroPontuacao, pontuarTexto, type CodigoErroPontuacao } from "@/lib/pontuarTexto";

interface BotaoDitadoProps {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  /** Valor atual do campo (o mesmo que vai no `value` do textarea). */
  valor: string;
  onChange: (novoValor: string) => void;
  /** "barra": ícones pequenos dentro da .rfm-toolbar. "pilula": botões com texto. */
  variante?: "barra" | "pilula";
  disabled?: boolean;
}

// Cada aviso de falha da IA aparece só uma vez por abertura do app (evita repetir a cada ditado).
const avisosJaMostrados = new Set<CodigoErroPontuacao>();

export function BotaoDitado({
  textareaRef,
  valor,
  onChange,
  variante = "barra",
  disabled = false,
}: BotaoDitadoProps) {
  const toast = useToast();
  const [pontuarIA, definirPontuarIA] = usePontuarComIA();
  const [pontuando, setPontuando] = useState(false);

  const baseRef = useRef({ antes: "", depois: "" });
  const ultimoEscritoRef = useRef(valor);
  const escritosRef = useRef<string[]>([valor]); // textos que o ditado atual pôs no campo
  const ecoRef = useRef(0); // até onde a tela já mostrou
  const valorAtualRef = useRef(valor);
  const pontuarIARef = useRef(pontuarIA);
  const pontuacaoRef = useRef(0); // identifica a pontuação em andamento (para descartar as antigas)
  // O navegador pode informar o cursor na posição 0 em um campo que a pessoa nunca
  // tocou. Só respeitamos o cursor se ela realmente focou o campo; senão, acrescenta no fim.
  const campoFocadoRef = useRef(false);

  useEffect(() => {
    valorAtualRef.current = valor;
    pontuarIARef.current = pontuarIA;
  });

  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    const marcar = () => {
      campoFocadoRef.current = true;
    };
    ta.addEventListener("focus", marcar);
    return () => ta.removeEventListener("focus", marcar);
  }, [textareaRef]);

  // Ao desmontar (modal fechado), uma pontuação ainda em andamento é descartada.
  useEffect(
    () => () => {
      pontuacaoRef.current += 1;
    },
    [],
  );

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

  const aoReceberTexto = useCallback(
    ({ final, parcial }: TextoDitado) => {
      const ditado = [final, parcial].filter(Boolean).join(" ");
      const { texto, cursor } = juntarDitado(baseRef.current.antes, ditado, baseRef.current.depois);
      ultimoEscritoRef.current = texto;
      escritosRef.current.push(texto);
      valorAtualRef.current = texto; // já vale antes de o React re-renderizar o campo
      onChange(texto);
      posicionarCursor(texto, cursor);
    },
    [onChange, posicionarCursor],
  );

  /** Depois que o ditado terminou: pede à IA para pontuar só o trecho que foi ditado. */
  const aoFinalizar = useCallback(async () => {
    if (!pontuarIARef.current) return;
    const { antes, depois } = baseRef.current;
    const escrito = ultimoEscritoRef.current;
    // só mexe se o campo ainda é exatamente "o que havia antes" + ditado + "o que havia depois"
    if (escrito.length < antes.length + depois.length) return;
    if (!escrito.startsWith(antes) || !escrito.endsWith(depois)) return;
    if (valorAtualRef.current !== escrito) return;
    const trecho = escrito.slice(antes.length, escrito.length - depois.length).trim();
    if (!trecho) return;

    const id = ++pontuacaoRef.current;
    setPontuando(true);
    const resultado = await pontuarTexto(trecho);
    if (id !== pontuacaoRef.current) return; // veio outro ditado, ou o modal fechou
    setPontuando(false);

    if (resultado.tipo === "erro") {
      const mensagem = mensagemErroPontuacao(resultado.codigo);
      if (mensagem && !avisosJaMostrados.has(resultado.codigo)) {
        avisosJaMostrados.add(resultado.codigo);
        toast.warning(mensagem);
      }
      return;
    }
    // a pessoa mexeu no campo enquanto a IA trabalhava: não sobrescreve
    if (valorAtualRef.current !== escrito) return;

    const { texto, cursor } = juntarDitado(antes, resultado.texto, depois);
    ultimoEscritoRef.current = texto;
    valorAtualRef.current = texto;
    onChange(texto);
    posicionarCursor(texto, cursor);
  }, [onChange, posicionarCursor, toast]);

  const { suportado, ouvindo, iniciar, parar, abortar } = useDitadoVoz({
    onTexto: aoReceberTexto,
    onErro: (mensagem) => toast.error(mensagem),
    onFim: () => {
      void aoFinalizar();
    },
  });

  // Se o campo mudou por outro caminho (digitação, negrito/lista, formulário limpo
  // pelo "Salvar e criar outro"), o ditado para para não sobrescrever a mudança.
  useEffect(() => {
    if (!ouvindo) return;
    const posicao = posicaoDoEco(escritosRef.current, ecoRef.current, valor);
    if (posicao < 0) abortar();
    else ecoRef.current = posicao;
  }, [valor, ouvindo, abortar]);

  const alternar = () => {
    if (disabled) return;
    if (ouvindo) {
      parar();
      return;
    }
    pontuacaoRef.current += 1; // descarta uma pontuação que ainda estivesse em andamento
    setPontuando(false);
    const ta = textareaRef.current;
    const usarCursor = ta !== null && campoFocadoRef.current;
    const inicio = usarCursor ? ta.selectionStart : valor.length;
    const fim = usarCursor ? ta.selectionEnd : valor.length;
    baseRef.current = { antes: valor.slice(0, inicio), depois: valor.slice(fim) };
    ultimoEscritoRef.current = valor;
    escritosRef.current = [valor];
    ecoRef.current = 0;
    iniciar();
  };

  const alternarIA = () => {
    if (disabled) return;
    definirPontuarIA(!pontuarIA);
  };

  const rotulo = ouvindo ? "Parar ditado" : "Ditar por voz";
  const dica =
    !suportado && !ouvindo
      ? "Ditado por voz não funciona neste navegador (use Chrome, Edge ou Safari)"
      : rotulo;
  const rotuloIA = pontuando
    ? "Pontuando com IA…"
    : pontuarIA
      ? "Pontuação por IA ligada: ao parar, o texto ditado é pontuado (toque para desligar)"
      : "Pontuação por IA desligada (toque para ligar)";

  const iconeIA = pontuando ? (
    <Loader2 className="h-3 w-3 animate-spin" />
  ) : (
    <Wand2 className="h-3 w-3" />
  );

  if (variante === "pilula") {
    return (
      <span className="inline-flex items-center gap-1.5">
        <button
          type="button"
          onClick={alternarIA}
          disabled={disabled}
          aria-pressed={pontuarIA}
          aria-label={rotuloIA}
          title={rotuloIA}
          className={
            "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-40 " +
            (pontuarIA
              ? "border-primary bg-primary/10 text-primary"
              : "border-border bg-surface text-foreground/70 hover:bg-surface-2 hover:text-foreground")
          }
        >
          {iconeIA}
          {pontuando ? "Pontuando…" : "Pontuar"}
        </button>
        <button
          type="button"
          onClick={alternar}
          disabled={disabled}
          aria-pressed={ouvindo}
          aria-label={rotulo}
          title={dica}
          className={
            "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors disabled:opacity-40 " +
            (ouvindo
              ? "animate-pulse border-red-500 bg-red-500/10 text-red-500"
              : "border-border bg-surface text-foreground/70 hover:bg-surface-2 hover:text-foreground")
          }
        >
          {ouvindo ? <Square className="h-3 w-3 fill-current" /> : <Mic className="h-3 w-3" />}
          {ouvindo ? "Ouvindo… toque para parar" : "Ditar"}
        </button>
      </span>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={alternarIA}
        disabled={disabled}
        aria-pressed={pontuarIA}
        aria-label={rotuloIA}
        title={rotuloIA}
        className={pontuarIA ? "rfm-mic-modo rfm-mic-modo--on" : "rfm-mic-modo"}
      >
        {iconeIA}
      </button>
      <button
        type="button"
        onClick={alternar}
        disabled={disabled}
        aria-pressed={ouvindo}
        aria-label={rotulo}
        title={dica}
        className={ouvindo ? "rfm-mic rfm-mic--on" : "rfm-mic"}
      >
        {ouvindo ? <Square className="h-3 w-3 fill-current" /> : <Mic className="h-3 w-3" />}
      </button>
    </>
  );
}
