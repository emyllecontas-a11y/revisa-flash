import { NotebookPen } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface BotaoPaginaDoAssuntoProps {
  onClick?: () => void;
  /** Quantidade de anotações do assunto. Sem valor, o contador não aparece. */
  contador?: number;
  /** Nome do assunto, usado só na descrição para leitores de tela. */
  nomeDoAssunto?: string;
  disabled?: boolean;
  className?: string;
}

export function BotaoPaginaDoAssunto({
  onClick,
  contador,
  nomeDoAssunto,
  disabled = false,
  className,
}: BotaoPaginaDoAssuntoProps) {
  const temContador = typeof contador === "number";
  const descricao = [
    "Ver anotações",
    nomeDoAssunto ? `de ${nomeDoAssunto}` : null,
    temContador ? `(${contador})` : null,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={onClick}
      disabled={disabled}
      aria-label={descricao}
      className={cn(
        "h-7 gap-1.5 rounded-full border-border bg-background/50 px-2.5 text-xs font-medium text-foreground/70 shadow-none hover:border-primary/40 hover:bg-primary/10 hover:text-primary",
        className,
      )}
    >
      <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" />
      Ver anotações
      {temContador && (
        <span
          className={cn(
            "inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] tabular-nums",
            contador > 0 ? "bg-primary/15 text-primary" : "bg-foreground/10 text-foreground/55",
          )}
          aria-hidden="true"
        >
          {contador > 99 ? "99+" : contador}
        </span>
      )}
    </Button>
  );
}
