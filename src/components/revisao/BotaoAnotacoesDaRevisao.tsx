import type { MouseEvent } from "react";
import { NotebookPen } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface BotaoAnotacoesDaRevisaoProps {
  /** Quantidade de anotações do assunto, mostrada como "Anotações (n)". */
  contador: number;
  onClick?: () => void;
  /** Nome do assunto, usado só na descrição para leitores de tela. */
  nomeDoAssunto?: string;
  disabled?: boolean;
  className?: string;
}

export function BotaoAnotacoesDaRevisao({
  contador,
  onClick,
  nomeDoAssunto,
  disabled = false,
  className,
}: BotaoAnotacoesDaRevisaoProps) {
  const rotulo = `Anotações (${contador > 99 ? "99+" : contador})`;

  function aoClicar(evento: MouseEvent<HTMLButtonElement>) {
    // O item de revisão do calendário também é clicável: o clique fica só neste botão.
    evento.stopPropagation();
    onClick?.();
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={aoClicar}
      disabled={disabled}
      aria-label={nomeDoAssunto ? `${rotulo} de ${nomeDoAssunto}` : undefined}
      title="Ver as anotações deste assunto"
      className={cn(
        "h-7 shrink-0 gap-1.5 rounded-full border-border bg-background/50 px-2.5 text-[11px] font-medium tabular-nums shadow-none hover:border-primary/40 hover:bg-primary/10 hover:text-primary",
        contador > 0 ? "text-foreground/75" : "text-foreground/50",
        className,
      )}
    >
      <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" />
      {rotulo}
    </Button>
  );
}
