import { Children, type ReactNode } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CloudCheck,
  CloudUpload,
  HardDrive,
  LoaderCircle,
  NotebookPen,
  Plus,
  Search,
  SearchX,
  Undo2,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type SincronizacaoDiario = "local" | "sincronizando" | "sincronizado" | "pendente";

export interface DiarioViewProps {
  dia: string;
  tituloData: string;
  busca: string;
  sincronizacao: SincronizacaoDiario;
  carregando: boolean;
  erro: string | null;
  armazenamentoCheio: boolean;
  avisoPendente: boolean;
  excluida: boolean;
  onBusca: (valor: string) => void;
  onDiaAnterior: () => void;
  onDiaSeguinte: () => void;
  onHoje: () => void;
  onNovoBloco: () => void;
  onDesfazer: () => void;
  children: ReactNode;
  filtros?: ReactNode;
  semResultadoDoFiltro?: boolean;
}

const SINCRONIZACOES: Record<
  SincronizacaoDiario,
  { texto: string; icone: LucideIcon; classe: string }
> = {
  local: {
    texto: "Salvo neste computador",
    icone: HardDrive,
    classe: "text-foreground/55",
  },
  sincronizando: {
    texto: "Sincronizando...",
    icone: LoaderCircle,
    classe: "text-primary",
  },
  sincronizado: {
    texto: "Sincronizado",
    icone: CloudCheck,
    classe: "text-success",
  },
  pendente: {
    texto: "Pendente de envio",
    icone: CloudUpload,
    classe: "text-warning",
  },
};

export function DiarioView({
  dia,
  tituloData,
  busca,
  sincronizacao,
  carregando,
  erro,
  armazenamentoCheio,
  avisoPendente,
  excluida,
  onBusca,
  onDiaAnterior,
  onDiaSeguinte,
  onHoje,
  onNovoBloco,
  onDesfazer,
  children,
  filtros,
  semResultadoDoFiltro = false,
}: DiarioViewProps) {
  const blocos = Children.toArray(children);
  const estadoSincronizacao = SINCRONIZACOES[sincronizacao];
  const IconeSincronizacao = estadoSincronizacao.icone;
  const semResultado = blocos.length === 0 && busca.trim().length > 0;

  return (
    <section
      className="rf-card overflow-hidden"
      aria-label="Diário Meu Segundo Cérebro"
      aria-busy={carregando}
      data-dia={dia}
    >
      <header className="border-b border-border bg-surface/60 px-6 py-6">
        <div className="flex items-start justify-between gap-6">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
              Diário pessoal
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-foreground">
              Meu Segundo Cérebro
            </h1>
            <p className="mt-2 flex items-center gap-2 text-sm text-foreground/60">
              <CalendarDays className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <time dateTime={dia}>{tituloData}</time>
            </p>
          </div>

          <div
            className={cn(
              "flex shrink-0 items-center gap-2 rounded-full border border-border bg-background/60 px-3 py-2 text-xs font-medium",
              estadoSincronizacao.classe,
            )}
            role="status"
            aria-live="polite"
          >
            <IconeSincronizacao
              className={cn("h-4 w-4", sincronizacao === "sincronizando" && "animate-spin")}
              aria-hidden="true"
            />
            <span>{estadoSincronizacao.texto}</span>
          </div>
        </div>

        <div className="mt-6 flex items-center gap-2">
          <div className="flex shrink-0 items-center rounded-xl border border-border bg-background p-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onDiaAnterior}
              className="h-8 w-8 rounded-lg text-foreground/65 hover:bg-surface-2 hover:text-foreground"
              aria-label="Dia anterior"
              title="Dia anterior"
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onDiaSeguinte}
              className="h-8 w-8 rounded-lg text-foreground/65 hover:bg-surface-2 hover:text-foreground"
              aria-label="Dia seguinte"
              title="Dia seguinte"
            >
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={onHoje}
            className="h-10 rounded-xl border-border bg-background px-4 shadow-none hover:bg-surface-2 hover:text-foreground"
          >
            Hoje
          </Button>

          <div className="relative ml-2 min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground/40"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={busca}
              onChange={(evento) => onBusca(evento.target.value)}
              placeholder="Buscar nas anotações deste dia"
              aria-label="Buscar anotações"
              className="h-10 rounded-xl border-border bg-background pl-10 pr-4 text-sm shadow-none placeholder:text-foreground/35 focus-visible:ring-2"
            />
          </div>

          <Button
            type="button"
            onClick={onNovoBloco}
            className="h-10 shrink-0 rounded-xl px-4 font-semibold shadow-none"
          >
            <Plus aria-hidden="true" />
            Nova anotação
          </Button>
        </div>
        {filtros != null && <div className="mt-4">{filtros}</div>}
      </header>

      <div className="space-y-4 p-6">
        {armazenamentoCheio && (
          <div
            className="flex items-start gap-3 rounded-xl border border-warning/35 bg-warning/10 p-4"
            role="alert"
          >
            <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-warning">O armazenamento está cheio</p>
              <p className="mt-1 text-xs leading-relaxed text-foreground/70">
                Seu texto continua na tela. Libere espaço neste computador antes de sair para não
                perder as próximas alterações.
              </p>
            </div>
          </div>
        )}

        {avisoPendente && (
          <div
            className="flex items-center gap-2.5 rounded-xl border border-border/80 bg-background/45 px-3.5 py-2.5 text-xs text-foreground/60"
            role="note"
          >
            <HardDrive className="h-4 w-4 shrink-0 text-primary/80" aria-hidden="true" />
            <p>As notas estão salvas neste computador e serão enviadas depois</p>
          </div>
        )}

        {excluida && (
          <div
            className="flex items-center justify-between gap-4 rounded-xl border border-border bg-surface-2 px-4 py-3"
            role="status"
            aria-live="polite"
          >
            <p className="text-sm font-medium text-foreground/85">Anotação excluída</p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onDesfazer}
              className="rounded-lg text-primary hover:bg-primary/10 hover:text-primary"
            >
              <Undo2 aria-hidden="true" />
              Desfazer
            </Button>
          </div>
        )}

        {carregando ? (
          <div className="space-y-4" role="status" aria-live="polite">
            <span className="sr-only">Carregando anotações</span>
            {[0, 1, 2].map((item) => (
              <div
                key={item}
                className="rounded-xl border border-border bg-surface p-5"
                aria-hidden="true"
              >
                <div className="h-4 w-11/12 animate-pulse rounded-full bg-foreground/10" />
                <div className="mt-3 h-4 w-8/12 animate-pulse rounded-full bg-foreground/10" />
                <div className="mt-3 h-4 w-4/12 animate-pulse rounded-full bg-foreground/10" />
              </div>
            ))}
          </div>
        ) : erro ? (
          <div
            className="flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-5"
            role="alert"
          >
            <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-destructive">
                Não foi possível carregar o diário
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-foreground/70">{erro}</p>
            </div>
          </div>
        ) : semResultadoDoFiltro ? (
          <div className="flex min-h-72 flex-col items-center justify-center rounded-xl border border-dashed border-border bg-background/35 px-6 py-12 text-center" role="status">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary">
              <SearchX className="h-6 w-6" aria-hidden="true" />
            </span>
            <h2 className="mt-4 font-display text-lg font-semibold">Nenhuma anotação com este filtro</h2>
            <p className="mt-1 max-w-md text-sm leading-relaxed text-foreground/55">
              Experimente outro marcador ou mostre as resolvidas e feitas.
            </p>
          </div>
        ) : blocos.length === 0 ? (
          <div className="flex min-h-72 flex-col items-center justify-center rounded-xl border border-dashed border-border bg-background/35 px-6 py-12 text-center">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary">
              {semResultado ? (
                <SearchX className="h-6 w-6" aria-hidden="true" />
              ) : (
                <NotebookPen className="h-6 w-6" aria-hidden="true" />
              )}
            </span>
            <h2 className="mt-4 font-display text-lg font-semibold">
              {semResultado ? "Nenhuma anotação encontrada" : "Este dia ainda está vazio"}
            </h2>
            <p className="mt-1 max-w-md text-sm leading-relaxed text-foreground/55">
              {semResultado
                ? `Não há anotações que correspondam a “${busca.trim()}”.`
                : "Escreva livremente. Suas ideias ficam organizadas aqui, um bloco de cada vez."}
            </p>
            <Button
              type="button"
              variant={semResultado ? "outline" : "default"}
              onClick={semResultado ? () => onBusca("") : onNovoBloco}
              className="mt-5 rounded-xl"
            >
              {semResultado ? "Limpar busca" : "Escrever a primeira anotação"}
            </Button>
          </div>
        ) : (
          <div className="space-y-4" aria-label="Anotações do dia">
            {blocos}
          </div>
        )}
      </div>
    </section>
  );
}
