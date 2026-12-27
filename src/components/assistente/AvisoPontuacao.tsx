import { Check, PowerOff, ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface AvisoPontuacaoProps {
  onEntendi: () => void;
  onDesligar: () => void;
  className?: string;
}

export function AvisoPontuacao({ onEntendi, onDesligar, className }: AvisoPontuacaoProps) {
  return (
    <div
      className={cn("rounded-xl border border-warning/30 bg-warning/10 p-3", className)}
      role="note"
    >
      <div className="flex items-start gap-2.5">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-xs leading-relaxed text-foreground/75">
            O texto ditado é enviado ao Gemini (Google) para pontuar. No plano gratuito ele pode ser
            usado pelo Google e lido por revisores. Não dite dados pessoais.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onEntendi}
              className="h-7 rounded-full px-3 text-xs text-primary hover:bg-primary/10 hover:text-primary"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Entendi
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onDesligar}
              className="h-7 rounded-full px-3 text-xs text-foreground/60 hover:bg-surface-2 hover:text-foreground"
            >
              <PowerOff className="h-3.5 w-3.5" aria-hidden="true" />
              Desligar
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
