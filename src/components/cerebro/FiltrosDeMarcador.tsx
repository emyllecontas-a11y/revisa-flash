import { useId } from "react";
import { CircleHelp, CircleX, ListTodo, Star } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import type { Marcador } from "./BotoesDeMarcador";

export interface FiltrosDeMarcadorProps {
  selecionados: Marcador[];
  /** `todas` é o total de anotações, não a soma dos marcadores combináveis. */
  contagens: Record<Marcador | "todas", number>;
  mostrarConcluidas: boolean;
  onAlternar: (marcador: Marcador) => void;
  onTodas: () => void;
  onMostrarConcluidas: (valor: boolean) => void;
}

const MARCADORES = [
  { valor: "duvida", rotulo: "Dúvida", Icone: CircleHelp },
  { valor: "errei", rotulo: "Errei", Icone: CircleX },
  { valor: "importante", rotulo: "Importante", Icone: Star },
  { valor: "tarefa", rotulo: "Tarefa", Icone: ListTodo },
] as const;

const chip = "h-8 gap-1.5 rounded-full border-border bg-background/50 px-3 text-xs shadow-none hover:bg-surface-2 hover:text-foreground";
const ativo = "border-primary/45 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary";
const contagem = "inline-flex min-w-5 items-center justify-center rounded-full bg-foreground/10 px-1.5 py-0.5 text-[10px] tabular-nums";

export function FiltrosDeMarcador({
  selecionados, contagens, mostrarConcluidas, onAlternar, onTodas, onMostrarConcluidas,
}: FiltrosDeMarcadorProps) {
  const concluidasId = useId();

  return (
    <div className="min-w-0 space-y-3" aria-label="Filtros de marcadores">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar anotações por marcador">
        <Button type="button" variant="outline" size="sm" onClick={onTodas}
          aria-pressed={selecionados.length === 0} className={cn(chip, selecionados.length === 0 && ativo)}>
          Todas
          <span className={contagem}>{contagens.todas}</span>
        </Button>
        {MARCADORES.map(({ valor, rotulo, Icone }) => (
          <Button key={valor} type="button" variant="outline" size="sm"
            aria-pressed={selecionados.includes(valor)} onClick={() => onAlternar(valor)}
            className={cn(chip, selecionados.includes(valor) && ativo)}>
            <Icone className="h-3.5 w-3.5" aria-hidden="true" />
            {rotulo}
            <span className={contagem}>{contagens[valor]}</span>
          </Button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <Checkbox id={concluidasId} checked={mostrarConcluidas}
          onCheckedChange={(valor) => onMostrarConcluidas(valor === true)} />
        <Label htmlFor={concluidasId} className="cursor-pointer text-xs font-normal text-foreground/65">
          Mostrar resolvidas e feitas
        </Label>
      </div>
    </div>
  );
}
