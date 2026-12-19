// src/components/flashcards/BotaoDitado.tsx
//
// Botão de microfone para ditar texto dentro de um <textarea> controlado.
// O texto falado entra na posição do cursor (ou substitui o trecho selecionado),
// aparece enquanto você fala e fica no campo, editável como qualquer texto.
//
// Uso:
//   <BotaoDitado textareaRef={ref} valor={texto} onChange={setTexto} />

import { useCallback, useEffect, useRef, type RefObject } from "react";
import { Mic, Square } from "lucide-react";
import { useDitadoVoz, type TextoDitado } from "@/hooks/useDitadoVoz";
import { useToast } from "@/hooks/useToast";
import { juntarDitado } from "@/lib/ditadoVoz";

interface BotaoDitadoProps {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  /** Valor atual do campo (o mesmo que vai no `value` do textarea). */
  valor: string;
  onChange: (novoValor: string) => void;
  /** "barra": ícone pequeno dentro da .rfm-toolbar. "pilula": botão com texto. */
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

  const aoReceberTexto = useCallback(
    ({ final, parcial }: TextoDitado) => {
      const ditado = [final, parcial].filter(Boolean).join(" ");
      const { texto, cursor } = juntarDitado(baseRef.current.antes, ditado, baseRef.current.depois);
      ultimoEscritoRef.current = texto;
      onChange(texto);

      const ta = textareaRef.current;
      if (ta) {
        requestAnimationFrame(() => {
          try {
            ta.setSelectionRange(cursor, cursor);
          } catch {
            /* campo já saiu da tela */
          }
          if (cursor >= texto.length) ta.scrollTop = ta.scrollHeight;
        });
      }
    },
    [onChange, textareaRef],
  );

  const { suportado, ouvindo, iniciar, parar, abortar } = useDitadoVoz({
    onTexto: aoReceberTexto,
    onErro: (mensagem) => toast.error(mensagem),
  });

  // Se o campo mudou por outro caminho (digitação, negrito/lista, formulário limpo
  // pelo "Salvar e criar outro"), o ditado para para não sobrescrever a mudança.
  useEffect(() => {
    if (ouvindo && valor !== ultimoEscritoRef.current) abortar();
  }, [valor, ouvindo, abortar]);

  const alternar = () => {
    if (disabled) return;
    if (ouvindo) {
      parar();
      return;
    }
    const ta = textareaRef.current;
    const usarCursor = ta !== null && campoFocadoRef.current;
    const inicio = usarCursor ? ta.selectionStart : valor.length;
    const fim = usarCursor ? ta.selectionEnd : valor.length;
    baseRef.current = { antes: valor.slice(0, inicio), depois: valor.slice(fim) };
    ultimoEscritoRef.current = valor;
    iniciar();
  };

  const rotulo = ouvindo ? "Parar ditado" : "Ditar por voz";
  const dica =
    !suportado && !ouvindo
      ? "Ditado por voz não funciona neste navegador (use Chrome, Edge ou Safari)"
      : rotulo;

  if (variante === "pilula") {
    return (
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
    );
  }

  return (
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
  );
}
