import { Children, type ReactNode } from "react";
import { ArrowUpRight, CheckCircle2, CircleAlert, Clock3, FileText, LoaderCircle, NotebookPen, Plus, X } from "lucide-react";

import { Button } from "@/components/ui/button";

export interface AnotacaoRapidaProps {
  aberta: boolean;
  onFechar: () => void;
  contexto?: string;
  sincronizacao: "local" | "sincronizando" | "sincronizado" | "pendente";
  carregando: boolean;
  erro?: string;
  espacoInferior?: number;
  onNovoBloco: () => void;
  onAbrirDiario: () => void;
  children?: ReactNode;
}

const ESTADOS = {
  local: { rotulo: "Local", Icone: FileText, classe: "text-foreground/50" },
  sincronizando: { rotulo: "Sincronizando...", Icone: LoaderCircle, classe: "text-primary" },
  sincronizado: { rotulo: "Sincronizado", Icone: CheckCircle2, classe: "text-success" },
  pendente: { rotulo: "Sincronização pendente", Icone: Clock3, classe: "text-warning" },
};

export function AnotacaoRapida({
  aberta, onFechar, contexto, sincronizacao, carregando, erro,
  espacoInferior = 0, onNovoBloco, onAbrirDiario, children,
}: AnotacaoRapidaProps) {
  if (!aberta) return null;

  const estado = ESTADOS[sincronizacao];
  const IconeEstado = estado.Icone;
  const temBlocos = Children.toArray(children).length > 0;

  return (
    <aside
      id="painel-anotacao-rapida"
      aria-label="Anotação rápida"
      className="fixed right-0 top-[68px] z-40 flex min-h-0 w-[390px] flex-col overflow-hidden border-l border-border bg-background shadow-elevated"
      style={{ bottom: Math.max(0, espacoInferior) }}
    >
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-border px-4">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
          <NotebookPen className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-base font-bold">Anotação rápida</h2>
          <p className="truncate text-[11px] text-foreground/50">Registre sem sair da aula</p>
        </div>
        <Button type="button" variant="ghost" size="icon" onClick={onFechar}
          className="h-8 w-8 shrink-0 rounded-lg text-foreground/50 hover:bg-surface-2 hover:text-foreground"
          aria-label="Fechar anotação rápida">
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </header>

      {contexto && (
        <div className="shrink-0 border-b border-border/70 px-4 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-foreground/45">Contexto atual</p>
          <p className="mt-1 break-words text-xs leading-relaxed text-foreground/75">{contexto}</p>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto p-4" aria-busy={carregando}>
        {carregando ? (
          <div className="rf-card p-4" role="status">
            <div className="flex items-center gap-2 text-xs text-foreground/65">
              <LoaderCircle className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
              Carregando anotações...
            </div>
            <div className="mt-4 space-y-2" aria-hidden="true">
              <div className="h-3 w-4/5 animate-pulse rounded-full bg-foreground/10" />
              <div className="h-3 w-3/5 animate-pulse rounded-full bg-foreground/10" />
              <div className="h-3 w-2/3 animate-pulse rounded-full bg-foreground/10" />
            </div>
          </div>
        ) : (
          <>
            {erro && (
              <div className="mb-4 rounded-xl border border-destructive/40 bg-destructive/10 p-4" role="alert">
                <div className="flex items-start gap-2.5">
                  <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-destructive">Não foi possível carregar as anotações</p>
                    <p className="mt-1 break-words text-xs leading-relaxed text-foreground/70">{erro}</p>
                  </div>
                </div>
              </div>
            )}
            {temBlocos ? (
              <div className="space-y-3">{children}</div>
            ) : !erro ? (
              <div className="rf-card px-5 py-8 text-center" role="status">
                <NotebookPen className="mx-auto h-8 w-8 text-primary/70" aria-hidden="true" />
                <p className="mt-3 text-sm font-semibold">Sua primeira anotação começa aqui</p>
                <p className="mt-1 text-xs leading-relaxed text-foreground/55">Guarde uma ideia, uma dúvida ou um ponto importante da aula.</p>
              </div>
            ) : null}
            <Button type="button" variant="outline" size="sm" onClick={onNovoBloco}
              className="mt-4 w-full rounded-xl border-dashed border-primary/40 bg-primary/5 text-primary hover:bg-primary/10 hover:text-primary">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Novo bloco
            </Button>
          </>
        )}
      </div>

      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border bg-background px-4 py-3">
        <span className={`inline-flex items-center gap-1.5 text-[10px] ${estado.classe}`} role="status" aria-live="polite">
          <IconeEstado className={`h-3.5 w-3.5 ${sincronizacao === "sincronizando" ? "animate-spin" : ""}`} aria-hidden="true" />
          {estado.rotulo}
        </span>
        <Button type="button" variant="link" size="sm" onClick={onAbrirDiario} className="h-7 gap-1 px-0 text-xs">
          Abrir diário
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </footer>
    </aside>
  );
}
