import { Keyboard, Mic, NotebookPen, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface PerguntaAnotacaoProps {
  /** "ouvindo": microfone ativo. "digitando": convida a escrever no campo abaixo. */
  modo: "ouvindo" | "digitando";
  onCancelar: () => void;
  className?: string;
}

export function PerguntaAnotacao({ modo, onCancelar, className }: PerguntaAnotacaoProps) {
  const ouvindo = modo === "ouvindo";

  return (
    <div
      className={cn(
        "rounded-xl border p-4",
        ouvindo ? "border-primary/40 bg-primary/10" : "border-border bg-surface",
        className,
      )}
      role="status"
    >
      <div className="flex items-start gap-3">
        <span
          className={cn(
            "relative grid h-10 w-10 shrink-0 place-items-center rounded-full",
            ouvindo ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary",
          )}
        >
          {ouvindo ? (
            <Mic className="h-4 w-4" aria-hidden="true" />
          ) : (
            <NotebookPen className="h-4 w-4" aria-hidden="true" />
          )}
          {ouvindo && (
            <span
              className="absolute inset-0 animate-ping rounded-full border border-primary/60"
              aria-hidden="true"
            />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">O que devo anotar?</p>
          {ouvindo ? (
            <p className="mt-0.5 text-xs leading-relaxed text-foreground/60">
              <span className="font-semibold text-primary">Ouvindo...</span> Fale a anotação
              naturalmente.
            </p>
          ) : (
            <p className="mt-0.5 flex items-start gap-1.5 text-xs leading-relaxed text-foreground/60">
              <Keyboard
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-foreground/45"
                aria-hidden="true"
              />
              Digite a anotação no campo abaixo.
            </p>
          )}
        </div>
      </div>

      {ouvindo && (
        <div className="mt-3 flex h-5 items-center justify-center gap-1" aria-hidden="true">
          {[12, 20, 10, 16, 8, 18, 12].map((altura, indice) => (
            <span
              key={indice}
              className="w-1 animate-pulse rounded-full bg-primary"
              style={{ height: `${altura}px`, animationDelay: `${indice * 90}ms` }}
            />
          ))}
        </div>
      )}

      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onCancelar}
        className="mt-3 h-7 rounded-full px-3 text-xs text-foreground/60 hover:bg-surface-2 hover:text-foreground"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
        Cancelar
      </Button>
    </div>
  );
}
