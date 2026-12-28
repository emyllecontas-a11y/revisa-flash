import { Mic } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useRecursosDesktop } from "@/hooks/useRecursosDesktop";
import { cn } from "@/lib/utils";

export interface BotaoModoAulaProps {
  onClick: () => void;
  /** Indica se o painel do Modo aula está aberto. */
  aberto?: boolean;
  /** Mostra um ponto pulsando quando o app está ouvindo. */
  ouvindo?: boolean;
  disabled?: boolean;
  className?: string;
}

/** Botão "Anotar na aula", para ficar perto do vídeo. Só aparece no computador. */
export function BotaoModoAula({
  onClick,
  aberto = false,
  ouvindo = false,
  disabled = false,
  className,
}: BotaoModoAulaProps) {
  const desktop = useRecursosDesktop();
  if (!desktop) return null;

  return (
    <Button
      type="button"
      variant="outline"
      onClick={onClick}
      disabled={disabled}
      aria-expanded={aberto}
      aria-pressed={aberto}
      className={cn(
        "rounded-xl border-border bg-background font-semibold shadow-none hover:border-primary/40 hover:bg-primary/10 hover:text-primary",
        aberto && "border-primary/50 bg-primary/10 text-primary",
        className,
      )}
    >
      <Mic aria-hidden="true" />
      Anotar na aula
      {ouvindo && (
        <>
          <span className="relative flex h-2 w-2" aria-hidden="true">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-60 motion-reduce:animate-none" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
          </span>
          <span className="sr-only">(ouvindo)</span>
        </>
      )}
    </Button>
  );
}
