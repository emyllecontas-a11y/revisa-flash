import { Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface BotaoPerguntarIaProps {
  onClick: () => void;
  /** Indica se o painel "Perguntar à IA" está aberto. */
  aberto?: boolean;
  disabled?: boolean;
  className?: string;
}

/** Botão "Perguntar à IA", para ficar ao lado de "Anotar neste assunto". */
export function BotaoPerguntarIa({
  onClick,
  aberto = false,
  disabled = false,
  className,
}: BotaoPerguntarIaProps) {
  return (
    <Button
      type="button"
      variant="outline"
      onClick={onClick}
      disabled={disabled}
      aria-haspopup="dialog"
      aria-expanded={aberto}
      className={cn(
        "rounded-xl border-border bg-background font-semibold shadow-none hover:border-primary/40 hover:bg-primary/10 hover:text-primary",
        aberto && "border-primary/50 bg-primary/10 text-primary",
        className,
      )}
    >
      <Sparkles aria-hidden="true" />
      Perguntar à IA
    </Button>
  );
}
