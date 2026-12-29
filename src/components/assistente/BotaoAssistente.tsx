import { Sparkles } from "lucide-react";

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ARIA_ASSISTENTE } from "@/lib/assistente/atalhos";
import { cn } from "@/lib/utils";

export interface BotaoAssistenteProps {
  aberto: boolean;
  onClick: () => void;
}

export function BotaoAssistente({ aberto, onClick }: BotaoAssistenteProps) {
  return (
    <TooltipProvider delayDuration={250}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={onClick}
            aria-label={aberto ? "Fechar assistente" : "Abrir assistente"}
            aria-expanded={aberto}
            aria-controls="painel-assistente"
            aria-keyshortcuts={ARIA_ASSISTENTE}
            className={cn(
              "relative inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              aberto
                ? "border-primary/60 bg-primary/15 text-primary shadow-glow"
                : "border-border bg-surface text-foreground/60 hover:bg-surface-2 hover:text-foreground",
            )}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {aberto && (
              <span
                className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-primary ring-2 ring-background"
                aria-hidden="true"
              />
            )}
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">Assistente (Ctrl+Shift+Espaço). Microfone: Alt+M</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
