import {
  forwardRef,
  useCallback,
  useLayoutEffect,
  useRef,
  type ChangeEventHandler,
  type FocusEventHandler,
  type ForwardedRef,
  type KeyboardEventHandler,
  type ReactNode,
} from "react";
import { Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";

export interface BlocoAnotacaoProps {
  valor: string;
  onChange: ChangeEventHandler<HTMLTextAreaElement>;
  onKeyDown?: KeyboardEventHandler<HTMLTextAreaElement>;
  onBlur?: FocusEventHandler<HTMLTextAreaElement>;
  onExcluir: () => void;
  ditado?: ReactNode;
  vinculos?: ReactNode;
  marcadores?: ReactNode;
  placeholder?: string;
  rotulo?: string;
}

function repassarRef(
  ref: ForwardedRef<HTMLTextAreaElement>,
  elemento: HTMLTextAreaElement | null,
) {
  if (typeof ref === "function") {
    ref(elemento);
  } else if (ref) {
    ref.current = elemento;
  }
}

export const BlocoAnotacao = forwardRef<HTMLTextAreaElement, BlocoAnotacaoProps>(
  function BlocoAnotacao(
    {
      valor,
      onChange,
      onKeyDown,
      onBlur,
      onExcluir,
      ditado,
      vinculos,
      marcadores,
      placeholder = "Escreva livremente...",
      rotulo = "Anotação",
    },
    ref,
  ) {
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);

    const definirRef = useCallback(
      (elemento: HTMLTextAreaElement | null) => {
        textareaRef.current = elemento;
        repassarRef(ref, elemento);
      },
      [ref],
    );

    useLayoutEffect(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;

      textarea.style.height = "0px";
      textarea.style.height = `${textarea.scrollHeight}px`;
    }, [valor]);

    return (
      <article className="rf-card overflow-hidden transition-colors focus-within:border-primary/55">
        <div className="px-5 pb-2 pt-4">
          <textarea
            ref={definirRef}
            value={valor}
            onChange={onChange}
            onKeyDown={onKeyDown}
            onBlur={onBlur}
            rows={3}
            aria-label={rotulo}
            placeholder={placeholder}
            autoComplete="off"
            className="min-h-24 w-full resize-none overflow-hidden border-0 bg-transparent p-0 text-[15px] leading-7 text-foreground shadow-none outline-hidden placeholder:text-foreground/35 focus-visible:ring-0"
          />
        </div>

        {vinculos != null && <div className="px-5 pb-3">{vinculos}</div>}
        {marcadores != null && <div className="px-5 pb-3">{marcadores}</div>}

        <footer className="flex min-h-12 items-center justify-between gap-3 border-t border-border/70 px-3 py-2">
          <div className="flex min-h-8 items-center" aria-label="Controle de ditado">
            {ditado}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onExcluir}
            className="rounded-lg text-foreground/45 hover:bg-destructive/10 hover:text-destructive"
            aria-label={`Excluir ${rotulo.toLowerCase()}`}
          >
            <Trash2 aria-hidden="true" />
            Excluir
          </Button>
        </footer>
      </article>
    );
  },
);

BlocoAnotacao.displayName = "BlocoAnotacao";
