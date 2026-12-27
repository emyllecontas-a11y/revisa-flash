import { useId } from "react";
import { ArrowUpRight, CalendarDays, Check, ListTodo, LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface TarefaDeHoje {
  id: string;
  texto: string;
  prazo: string | null;
  atrasada: boolean;
}

export interface TarefasDeHojeProps {
  tarefas: TarefaDeHoje[];
  carregando: boolean;
  onFeita: (id: string) => void;
  onAbrir: (id: string) => void;
}

export function TarefasDeHoje({ tarefas, carregando, onFeita, onAbrir }: TarefasDeHojeProps) {
  const tituloId = useId();
  if (tarefas.length === 0) return null;

  return (
    <section className="mt-4" aria-labelledby={tituloId} aria-busy={carregando}>
      <h3 id={tituloId} className="mb-2 flex items-center gap-2 text-xs font-semibold text-foreground/60">
        <ListTodo className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
        Tarefas das anotações ({tarefas.length})
      </h3>
      {carregando ? (
        <p className="flex items-center gap-2 rounded-xl bg-background/40 p-3 text-xs text-foreground/60" role="status">
          <LoaderCircle className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
          Carregando tarefas...
        </p>
      ) : (
        <ul className="space-y-2">
          {tarefas.map((tarefa) => (
            <li key={tarefa.id} className={cn(
              "flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-background/40 p-3",
              tarefa.atrasada && "border-warning/30",
            )}>
              <div className="min-w-0 flex-1">
                <button type="button" onClick={() => onAbrir(tarefa.id)}
                  className="group flex max-w-full items-start gap-1.5 rounded-md text-left text-sm font-medium text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="min-w-0 break-words">{tarefa.texto}</span>
                  <ArrowUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-foreground/40 group-hover:text-primary" aria-hidden="true" />
                </button>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-foreground/55">
                  {tarefa.prazo ? (
                    <span className="inline-flex items-center gap-1">
                      <CalendarDays className="h-3 w-3" aria-hidden="true" />
                      <time dateTime={tarefa.prazo}>{tarefa.prazo.split("-").reverse().join("/")}</time>
                    </span>
                  ) : <span>Sem prazo</span>}
                  {tarefa.atrasada && <span className="rounded-full bg-warning/10 px-2 py-0.5 font-medium text-warning">Atrasada</span>}
                </div>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => onFeita(tarefa.id)}
                aria-label={`Marcar como feita: ${tarefa.texto}`}
                className="shrink-0 rounded-full border-border bg-transparent px-3 shadow-none hover:bg-success/10 hover:text-success">
                <Check aria-hidden="true" />
                Feita
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
