import { useId } from "react";
import { Check, CircleHelp, CircleX, ListTodo, NotebookPen, Star, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export type Marcador = "duvida" | "errei" | "importante" | "tarefa";

export interface BotoesDeMarcadorProps {
  ativos: Marcador[];
  onAlternar: (marcador: Marcador) => void;
  duvidaResolvida: boolean;
  onResolverDuvida: () => void;
  onReabrirDuvida: () => void;
  noCaderno: boolean;
  onEnviarAoCaderno: () => void;
  prazo: string | null;
  onPrazo: (valor: string | null) => void;
  tarefaFeita: boolean;
  onAlternarFeita: () => void;
}

const MARCADORES = [
  { valor: "duvida", rotulo: "Dúvida", Icone: CircleHelp },
  { valor: "errei", rotulo: "Errei", Icone: CircleX },
  { valor: "importante", rotulo: "Importante", Icone: Star },
  { valor: "tarefa", rotulo: "Tarefa", Icone: ListTodo },
] as const;

export function BotoesDeMarcador({
  ativos, onAlternar, duvidaResolvida, onResolverDuvida, onReabrirDuvida,
  noCaderno, onEnviarAoCaderno, prazo, onPrazo, tarefaFeita, onAlternarFeita,
}: BotoesDeMarcadorProps) {
  const prazoId = useId();

  return (
    <div className="min-w-0 space-y-3" aria-label="Marcadores da anotação">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Selecionar marcadores">
        {MARCADORES.map(({ valor, rotulo, Icone }) => (
          <Button
            key={valor}
            type="button"
            size="sm"
            variant="outline"
            aria-pressed={ativos.includes(valor)}
            onClick={() => onAlternar(valor)}
            className={cn(
              "h-7 gap-1 rounded-lg border-border bg-background/40 px-2 text-[11px] shadow-none [&_svg]:size-3 hover:bg-surface-2 hover:text-foreground",
              ativos.includes(valor) && "border-primary/45 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary",
            )}
          >
            <Icone aria-hidden="true" />
            {rotulo}
          </Button>
        ))}
      </div>

      {ativos.includes("duvida") && (
        <div className="flex flex-wrap items-center gap-2" aria-label="Estado da dúvida">
          {duvidaResolvida ? (
            <>
              <span className="inline-flex items-center gap-1 rounded-lg border border-success/30 bg-success/10 px-2 py-1 text-[11px] font-medium text-success" role="status">
                <Check className="h-3 w-3" aria-hidden="true" />
                Dúvida resolvida
              </span>
              <Button type="button" variant="ghost" size="sm" onClick={onReabrirDuvida}
                className="h-7 rounded-lg px-2 text-[11px] text-foreground/70 hover:bg-surface-2 hover:text-foreground">
                Reabrir
              </Button>
            </>
          ) : (
            <Button type="button" variant="outline" size="sm" onClick={onResolverDuvida}
              className="h-7 rounded-lg border-border bg-background/40 px-2 text-[11px] shadow-none hover:bg-surface-2 hover:text-foreground">
              <Check aria-hidden="true" />
              Resolvida
            </Button>
          )}
        </div>
      )}

      {ativos.includes("errei") && (
        <Button type="button" variant="outline" size="sm" disabled={noCaderno}
          onClick={onEnviarAoCaderno}
          className={cn(
            "h-auto min-h-7 max-w-full justify-start whitespace-normal rounded-lg border-border bg-background/40 px-2 py-1.5 text-left text-[11px] shadow-none hover:bg-surface-2 hover:text-foreground",
            noCaderno && "border-success/30 bg-success/10 text-success disabled:opacity-100",
          )}>
          {noCaderno ? <Check aria-hidden="true" /> : <NotebookPen aria-hidden="true" />}
          {noCaderno ? "No Caderno de Erros" : "Enviar ao Caderno de Erros"}
        </Button>
      )}

      {ativos.includes("tarefa") && (
        <div className="space-y-2 rounded-lg border border-border/70 bg-background/30 p-2.5">
          <Label htmlFor={prazoId} className="text-[11px] text-foreground/65">Prazo (opcional)</Label>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Input id={prazoId} type="date" value={prazo ?? ""}
              onChange={(evento) => onPrazo(evento.target.value || null)}
              className="h-8 min-w-0 w-40 max-w-full rounded-lg border-border bg-background text-xs shadow-none [color-scheme:dark] in-[.light]:[color-scheme:light]" />
            <Button type="button" variant="ghost" size="icon" disabled={!prazo}
              onClick={() => onPrazo(null)} aria-label="Limpar prazo" title="Limpar prazo"
              className="h-8 w-8 shrink-0 rounded-lg text-foreground/55 hover:bg-surface-2 hover:text-foreground">
              <X aria-hidden="true" />
            </Button>
            <Button type="button" variant="outline" size="sm" aria-pressed={tarefaFeita}
              onClick={onAlternarFeita}
              className={cn(
                "h-8 gap-1 rounded-lg border-border bg-background px-2 text-[11px] shadow-none hover:bg-surface-2 hover:text-foreground",
                tarefaFeita && "border-success/30 bg-success/10 text-success hover:bg-success/15 hover:text-success",
              )}>
              <Check aria-hidden="true" />
              Feita
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
