import type { ReactNode } from "react";
import { Check, Plus, X } from "lucide-react";

import { cn } from "@/lib/utils";

export interface VinculoDeAssunto {
  id: string;
  nome: string;
  tipo: "disciplina" | "topico" | "subtopico";
  origem: "texto" | "contexto" | "manual";
  sugestao: boolean;
}

export interface ChipsDeVinculoProps {
  vinculos: VinculoDeAssunto[];
  rotuloContexto?: string;
  onAbrir: (id: string) => void;
  onRemover: (id: string) => void;
  onAceitar: (id: string) => void;
  adicionar?: ReactNode;
}

const ROTULOS = { disciplina: "Disciplina", topico: "Tópico", subtopico: "Subtópico" };

export function ChipsDeVinculo({
  vinculos,
  rotuloContexto = "pela aula em andamento",
  onAbrir,
  onRemover,
  onAceitar,
  adicionar,
}: ChipsDeVinculoProps) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2" aria-label="Assuntos vinculados">
      {vinculos.map((vinculo) => (
        <span
          key={vinculo.id}
          className={cn(
            "inline-flex min-w-0 max-w-full flex-wrap items-center gap-1 rounded-xl border px-2 py-1 text-xs",
            vinculo.sugestao
              ? "border-dashed border-primary/45 bg-primary/5"
              : "border-border bg-surface-2/60",
          )}
        >
          <button
            type="button"
            onClick={() => onAbrir(vinculo.id)}
            title={`${ROTULOS[vinculo.tipo]}: ${vinculo.nome}`}
            aria-label={`Abrir ${ROTULOS[vinculo.tipo].toLowerCase()}: ${vinculo.nome}`}
            className="min-w-0 max-w-full rounded-md px-1 py-1 text-left text-foreground/75 transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="block max-w-48 truncate">{vinculo.nome}</span>
          </button>
          {vinculo.origem === "contexto" && (
            <span className="max-w-full break-words px-1 text-[10px] text-foreground/50">
              {rotuloContexto}
            </span>
          )}
          {vinculo.sugestao && (
            <button
              type="button"
              onClick={() => onAceitar(vinculo.id)}
              aria-label={`Aceitar sugestão: ${vinculo.nome}`}
              className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 font-medium text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Check className="h-3 w-3" aria-hidden="true" />
              Aceitar
            </button>
          )}
          <button
            type="button"
            onClick={() => onRemover(vinculo.id)}
            aria-label={`${vinculo.sugestao ? "Recusar sugestão" : "Remover vínculo"}: ${vinculo.nome}`}
            title={vinculo.sugestao ? "Recusar sugestão" : "Remover vínculo"}
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-foreground/45 transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        </span>
      ))}
      {adicionar ?? (
        <span className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-foreground/50">
          <Plus className="h-3 w-3" aria-hidden="true" />
          assunto
        </span>
      )}
    </div>
  );
}
