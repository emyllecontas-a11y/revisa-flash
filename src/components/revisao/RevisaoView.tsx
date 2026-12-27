import { useId, type ReactNode } from "react";
import {
  ArrowLeft,
  BookOpen,
  Brain,
  CalendarDays,
  Check,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  CircleX,
  Clock,
  Eye,
  LoaderCircle,
  NotebookPen,
  PartyPopper,
  RotateCw,
  SkipForward,
  Star,
  Undo2,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

export type EstadoRevisao = "revisando" | "carregando" | "vazia" | "erro" | "resumo";
export type NivelDeRevisao = 1 | 2 | 3 | 4 | 5;

export interface AssuntoEmRevisao {
  nome: string;
  disciplina?: string;
  /** Nível da revisão, de D1 a D5. */
  nivel: NivelDeRevisao;
  /** Mostra a etiqueta "Atrasada". */
  atrasada?: boolean;
  /** Data original da revisão já formatada, ex.: "20/12/2026". Aparece ao lado de "Atrasada". */
  eraPara?: string;
}

/** Blocos de anotação já existentes, separados por grupo. Grupos sem conteúdo não aparecem. */
export interface AnotacoesDaRevisao {
  importantes?: ReactNode;
  erros?: ReactNode;
  duvidas?: ReactNode;
  demais?: ReactNode;
}

export interface ItemDoResumoDaRevisao {
  id: string;
  nome: string;
  disciplina?: string;
  nivel: NivelDeRevisao;
}

export interface ResumoDaRevisao {
  concluidas: ItemDoResumoDaRevisao[];
  puladas: ItemDoResumoDaRevisao[];
}

export interface RevisaoViewProps {
  /** Padrão: "revisando". */
  estado?: EstadoRevisao;
  /** Posição do assunto atual, começando em 1 (o "3" de "3 de 8"). */
  posicao?: number;
  /** Total de assuntos desta revisão (o "8" de "3 de 8"). */
  total?: number;
  incluirAtrasadas: boolean;
  onMudarIncluirAtrasadas: (incluir: boolean) => void;
  onVoltar: () => void;
  /** Assunto mostrado no estado "revisando". */
  assunto?: AssuntoEmRevisao;
  /** Enquanto for falso, as anotações ficam escondidas. */
  revelado?: boolean;
  onRevelar?: () => void;
  anotacoes?: AnotacoesDaRevisao;
  /** Campo para anotar ali mesmo. Aparece só depois de revelar. */
  novaAnotacao?: ReactNode;
  onConcluir?: () => void;
  onPular?: () => void;
  /** Mostra "Salvando..." em "Concluir revisão" e bloqueia as ações. */
  salvando?: boolean;
  /** Bloqueia "Concluir revisão" e "Pular". */
  desabilitado?: boolean;
  /** Com valor, mostra o aviso "Revisão concluída" com o botão "Desfazer". */
  avisoConcluida?: { nome?: string } | null;
  onDesfazer?: () => void;
  desfazendo?: boolean;
  /** Estado de erro: detalhe opcional. */
  mensagemErro?: string;
  onTentarDeNovo?: () => void;
  /** Listas do estado "resumo". */
  resumo?: ResumoDaRevisao;
  onAbrirCalendario?: () => void;
  className?: string;
}

/** Mesmas cores usadas nas etiquetas de revisão do calendário. */
const CORES_DO_NIVEL: Record<NivelDeRevisao, string> = {
  1: "#FE7802",
  2: "#E8A87C",
  3: "#E0A5C0",
  4: "#D4A88E",
  5: "#C97FA8",
};

const GRUPOS: { id: keyof AnotacoesDaRevisao; rotulo: string; icone: LucideIcon }[] = [
  { id: "importantes", rotulo: "Importantes", icone: Star },
  { id: "erros", rotulo: "Erros", icone: CircleX },
  { id: "duvidas", rotulo: "Dúvidas abertas", icone: CircleHelp },
  { id: "demais", rotulo: "Demais", icone: NotebookPen },
];

const CLASSE_BOTAO_CONTORNO =
  "rounded-xl border-border bg-background shadow-none hover:bg-surface-2 hover:text-foreground";

function temConteudo(conteudo: ReactNode) {
  if (conteudo == null || conteudo === false || conteudo === "") return false;
  return !(Array.isArray(conteudo) && conteudo.length === 0);
}

function Esqueleto({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-full bg-foreground/10", className)} />;
}

function EtiquetaDeNivel({ nivel, className }: { nivel: NivelDeRevisao; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
        className,
      )}
      style={{ backgroundColor: CORES_DO_NIVEL[nivel], color: "#290E1F" }}
    >
      <span className="sr-only">Nível da revisão: </span>D{nivel}
    </span>
  );
}

function EstadoCentral({
  icone: Icone,
  classeDoIcone,
  titulo,
  texto,
  alerta = false,
  children,
}: {
  icone: LucideIcon;
  classeDoIcone: string;
  titulo: string;
  texto: string;
  alerta?: boolean;
  children?: ReactNode;
}) {
  return (
    <section
      className="rf-card flex min-h-80 flex-col items-center justify-center px-6 py-14 text-center"
      role={alerta ? "alert" : "status"}
    >
      <span className={cn("grid h-12 w-12 place-items-center rounded-2xl", classeDoIcone)}>
        <Icone className="h-6 w-6" aria-hidden="true" />
      </span>
      <h2 className="mt-4 font-display text-xl font-semibold text-foreground">{titulo}</h2>
      <p className="mt-1 max-w-md text-sm leading-relaxed text-foreground/60">{texto}</p>
      {children && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">{children}</div>
      )}
    </section>
  );
}

function ListaDoResumo({
  titulo,
  icone: Icone,
  classeDoIcone,
  itens,
  vazio,
}: {
  titulo: string;
  icone: LucideIcon;
  classeDoIcone: string;
  itens: ItemDoResumoDaRevisao[];
  vazio: string;
}) {
  const tituloId = useId();

  return (
    <section
      className="min-w-0 rounded-xl border border-border/70 bg-background/35"
      aria-labelledby={tituloId}
    >
      <h3
        id={tituloId}
        className="flex items-center gap-2 px-4 pb-3 pt-4 text-sm font-semibold text-foreground"
      >
        <Icone className={cn("h-4 w-4 shrink-0", classeDoIcone)} aria-hidden="true" />
        {titulo}
        <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-foreground/10 px-2 py-0.5 text-[11px] font-normal tabular-nums text-foreground/65">
          {itens.length}
        </span>
      </h3>
      {itens.length === 0 ? (
        <p className="px-4 pb-4 text-xs leading-relaxed text-foreground/55">{vazio}</p>
      ) : (
        <ul className="max-h-[21rem] divide-y divide-border/70 overflow-y-auto border-t border-border/70">
          {itens.map((item) => (
            <li key={item.id} className="flex items-center gap-3 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground/85">{item.nome}</p>
                {item.disciplina && (
                  <p className="truncate text-[11px] text-foreground/50">{item.disciplina}</p>
                )}
              </div>
              <EtiquetaDeNivel nivel={item.nivel} className="px-2 text-[10px]" />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function RevisaoView({
  estado = "revisando",
  posicao = 0,
  total = 0,
  incluirAtrasadas,
  onMudarIncluirAtrasadas,
  onVoltar,
  assunto,
  revelado = false,
  onRevelar,
  anotacoes,
  novaAnotacao,
  onConcluir,
  onPular,
  salvando = false,
  desabilitado = false,
  avisoConcluida,
  onDesfazer,
  desfazendo = false,
  mensagemErro,
  onTentarDeNovo,
  resumo,
  onAbrirCalendario,
  className,
}: RevisaoViewProps) {
  const baseId = useId();
  const carregando = estado === "carregando";
  const revisando = estado === "revisando" && assunto != null;
  const percentual = total > 0 ? Math.min(100, Math.max(0, (posicao / total) * 100)) : 0;
  const gruposComConteudo = GRUPOS.filter((grupo) => temConteudo(anotacoes?.[grupo.id]));
  const acoesBloqueadas = salvando || desabilitado;
  const concluidas = resumo?.concluidas ?? [];
  const puladas = resumo?.puladas ?? [];

  return (
    <div
      className={cn("mx-auto w-full max-w-4xl space-y-4", className)}
      aria-busy={carregando || undefined}
    >
      <header className="rf-card overflow-hidden">
        <div className="bg-surface/60 px-6 pb-5 pt-4">
          <div className="flex items-center justify-between gap-4">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onVoltar}
              className="-ml-2 rounded-lg text-foreground/65 hover:bg-surface-2 hover:text-foreground"
            >
              <ArrowLeft aria-hidden="true" />
              Voltar
            </Button>
            <div className="flex items-center gap-2.5">
              <Label
                htmlFor={`${baseId}-atrasadas`}
                className="cursor-pointer text-sm font-medium text-foreground/70"
              >
                Incluir todas as atrasadas
              </Label>
              <Switch
                id={`${baseId}-atrasadas`}
                checked={incluirAtrasadas}
                onCheckedChange={onMudarIncluirAtrasadas}
                disabled={carregando}
              />
            </div>
          </div>

          <div className="mt-3 flex items-end justify-between gap-4">
            <h1 className="font-display text-3xl font-bold tracking-tight text-foreground">
              Revisão
            </h1>
            {revisando && (
              <p className="pb-1 text-sm font-semibold tabular-nums text-foreground/80">
                <span className="sr-only">Progresso: </span>
                {posicao} de {total}
              </p>
            )}
            {carregando && <Esqueleto className="mb-2 h-4 w-14" />}
          </div>

          {revisando && (
            <Progress
              value={percentual}
              aria-label="Progresso da revisão"
              aria-valuetext={`${posicao} de ${total}`}
              className="mt-3 h-2"
            />
          )}
          {carregando && <Esqueleto className="mt-3 h-2 w-full" />}
        </div>
      </header>

      {avisoConcluida && !carregando && (
        <div
          className="flex items-center gap-3 rounded-xl border border-success/35 bg-success/10 px-4 py-3"
          role="status"
        >
          <CircleCheck className="h-5 w-5 shrink-0 text-success" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-foreground">Revisão concluída</p>
            {avisoConcluida.nome && (
              <p className="truncate text-xs text-foreground/60">{avisoConcluida.nome}</p>
            )}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onDesfazer}
            disabled={desfazendo}
            className={cn(CLASSE_BOTAO_CONTORNO, "rounded-lg")}
          >
            {desfazendo ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <Undo2 aria-hidden="true" />
            )}
            Desfazer
          </Button>
        </div>
      )}

      {carregando && (
        <div className="rf-card p-6" role="status">
          <span className="sr-only">Carregando revisão</span>
          <div aria-hidden="true">
            <div className="flex gap-2">
              <Esqueleto className="h-5 w-10" />
              <Esqueleto className="h-5 w-20" />
            </div>
            <Esqueleto className="mt-4 h-8 w-8/12" />
            <Esqueleto className="mt-3 h-4 w-4/12" />
            <div className="mt-6 rounded-xl border border-border bg-background/35 p-8">
              <Esqueleto className="mx-auto h-4 w-5/12" />
              <Esqueleto className="mx-auto mt-4 h-9 w-48" />
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <Esqueleto className="h-9 w-24" />
              <Esqueleto className="h-9 w-40" />
            </div>
          </div>
        </div>
      )}

      {estado === "erro" && (
        <EstadoCentral
          icone={CircleAlert}
          classeDoIcone="bg-destructive/10 text-destructive"
          titulo="Não foi possível carregar a revisão"
          texto={mensagemErro ?? "Tente de novo em instantes."}
          alerta
        >
          <Button type="button" onClick={onTentarDeNovo} className="rounded-xl shadow-none">
            <RotateCw aria-hidden="true" />
            Tentar de novo
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={onVoltar}
            className={CLASSE_BOTAO_CONTORNO}
          >
            Voltar
          </Button>
        </EstadoCentral>
      )}

      {(estado === "vazia" || (estado === "revisando" && !assunto)) && (
        <EstadoCentral
          icone={CircleCheck}
          classeDoIcone="bg-primary/10 text-primary"
          titulo="Nada para revisar"
          texto={
            incluirAtrasadas
              ? "Você não tem revisões para hoje nem atrasadas."
              : "Você não tem revisões para hoje. Para ver as que ficaram para trás, ligue “Incluir todas as atrasadas”."
          }
        >
          {onAbrirCalendario && (
            <Button
              type="button"
              variant="outline"
              onClick={onAbrirCalendario}
              className={CLASSE_BOTAO_CONTORNO}
            >
              <CalendarDays aria-hidden="true" />
              Ir para o calendário
            </Button>
          )}
        </EstadoCentral>
      )}

      {estado === "resumo" && (
        <section className="rf-card p-6" aria-labelledby={`${baseId}-resumo`}>
          <div className="flex items-center gap-4">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
              <PartyPopper className="h-6 w-6" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2
                id={`${baseId}-resumo`}
                className="font-display text-xl font-semibold text-foreground"
              >
                Revisão finalizada
              </h2>
              <p className="mt-0.5 text-sm text-foreground/60">
                {concluidas.length} {concluidas.length === 1 ? "concluída" : "concluídas"} e{" "}
                {puladas.length} {puladas.length === 1 ? "pulada" : "puladas"}.
              </p>
            </div>
            <Button type="button" onClick={onAbrirCalendario} className="rounded-xl shadow-none">
              <CalendarDays aria-hidden="true" />
              Ir para o calendário
            </Button>
          </div>

          <div className="mt-5 grid grid-cols-2 items-start gap-4">
            <ListaDoResumo
              titulo="Concluídas"
              icone={CircleCheck}
              classeDoIcone="text-success"
              itens={concluidas}
              vazio="Nenhuma revisão concluída desta vez."
            />
            <ListaDoResumo
              titulo="Puladas"
              icone={SkipForward}
              classeDoIcone="text-foreground/55"
              itens={puladas}
              vazio="Nenhuma revisão pulada."
            />
          </div>
        </section>
      )}

      {revisando && (
        <article className="rf-card overflow-hidden" aria-labelledby={`${baseId}-assunto`}>
          <div className="px-6 pb-5 pt-6">
            <div className="flex flex-wrap items-center gap-2">
              <EtiquetaDeNivel nivel={assunto.nivel} />
              {assunto.atrasada && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-destructive/35 bg-destructive/10 px-2.5 py-0.5 text-[11px] font-semibold text-destructive">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  Atrasada
                  {assunto.eraPara && (
                    <span className="font-normal opacity-80">· era para {assunto.eraPara}</span>
                  )}
                </span>
              )}
            </div>
            <h2
              id={`${baseId}-assunto`}
              className="mt-3 break-words font-display text-2xl font-bold tracking-tight text-foreground"
            >
              {assunto.nome}
            </h2>
            {assunto.disciplina && (
              <p className="mt-2 flex min-w-0 items-center gap-2 text-sm text-foreground/60">
                <BookOpen className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="sr-only">Disciplina:</span>
                <span className="min-w-0 break-words">{assunto.disciplina}</span>
              </p>
            )}
          </div>

          <div className="border-t border-border px-6 py-6">
            {!revelado ? (
              <div className="flex flex-col items-center rounded-xl border border-dashed border-border bg-background/35 px-6 py-12 text-center">
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary">
                  <Brain className="h-6 w-6" aria-hidden="true" />
                </span>
                <p className="mt-4 font-display text-lg font-semibold text-foreground">
                  Tente lembrar o que sabe
                </p>
                <p className="mt-1 max-w-md text-sm leading-relaxed text-foreground/55">
                  Suas anotações estão escondidas. Puxe o assunto da memória antes de conferir.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={onRevelar}
                  className={cn(CLASSE_BOTAO_CONTORNO, "mt-5")}
                >
                  <Eye aria-hidden="true" />
                  Ver minhas anotações
                </Button>
              </div>
            ) : (
              <div className="space-y-6">
                {gruposComConteudo.length === 0 ? (
                  <div
                    className="flex flex-col items-center rounded-xl border border-dashed border-border bg-background/35 px-6 py-8 text-center"
                    role="status"
                  >
                    <span className="grid h-11 w-11 place-items-center rounded-2xl bg-primary/10 text-primary">
                      <NotebookPen className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <p className="mt-3 font-display text-base font-semibold text-foreground">
                      Sem anotações
                    </p>
                    <p className="mt-1 max-w-md text-sm leading-relaxed text-foreground/55">
                      Este assunto ainda não tem anotações.
                    </p>
                  </div>
                ) : (
                  gruposComConteudo.map(({ id, rotulo, icone: Icone }) => (
                    <section key={id} aria-labelledby={`${baseId}-grupo-${id}`}>
                      <h3
                        id={`${baseId}-grupo-${id}`}
                        className="mb-3 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-foreground/60"
                      >
                        <Icone className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                        {rotulo}
                      </h3>
                      <div className="space-y-4">{anotacoes?.[id]}</div>
                    </section>
                  ))
                )}

                {novaAnotacao != null && (
                  <section
                    className="border-t border-border/70 pt-5"
                    aria-labelledby={`${baseId}-anotar`}
                  >
                    <h3
                      id={`${baseId}-anotar`}
                      className="mb-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-foreground/60"
                    >
                      Anotar agora
                    </h3>
                    {novaAnotacao}
                  </section>
                )}
              </div>
            )}
          </div>

          <footer className="flex items-center justify-end gap-2 border-t border-border bg-surface/60 px-6 py-4">
            <Button
              type="button"
              variant="outline"
              onClick={onPular}
              disabled={acoesBloqueadas}
              className={CLASSE_BOTAO_CONTORNO}
            >
              <SkipForward aria-hidden="true" />
              Pular
            </Button>
            <Button
              type="button"
              onClick={onConcluir}
              disabled={acoesBloqueadas}
              className="min-w-44 rounded-xl shadow-none"
            >
              {salvando ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <Check aria-hidden="true" />
              )}
              {salvando ? "Salvando..." : "Concluir revisão"}
            </Button>
          </footer>
        </article>
      )}
    </div>
  );
}
