import { useId, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  ChevronDown,
  CircleAlert,
  CircleHelp,
  CircleX,
  FileX,
  ListTodo,
  NotebookPen,
  RotateCw,
  Star,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

export type EstadoPaginaDoAssunto = "pronta" | "carregando" | "vazia" | "erro" | "inexistente";
export type TipoDeAssunto = "disciplina" | "topico" | "subtopico";
export type StatusDoAssunto = "nao_estudado" | "estudando" | "revisado" | "dominado";
export type SecaoDoAssunto = "duvidas" | "erros" | "importantes" | "tarefas" | "todas";
export type AtividadeDoDia = "estudo" | "revisao" | "anotacao";

export interface SecaoDeAnotacoes {
  /** Número mostrado no contador da seção. */
  total: number;
  /** Blocos de anotação já existentes. Sem conteúdo, aparece o estado vazio. */
  anotacoes?: ReactNode;
}

export interface DiaDeAnotacoes {
  /** Data no formato AAAA-MM-DD. */
  dia: string;
  /** Data por extenso, ex.: "Sexta-feira, 18 de dezembro". */
  titulo: string;
  total: number;
  anotacoes: ReactNode;
}

export interface DiaDeEstudo {
  /** Data no formato AAAA-MM-DD. */
  dia: string;
  /** Data por extenso, ex.: "Sexta-feira, 18 de dezembro". */
  titulo: string;
  atividades: AtividadeDoDia[];
}

export interface PaginaDoAssuntoProps {
  /** Padrão: "pronta". */
  estado?: EstadoPaginaDoAssunto;
  tipo: TipoDeAssunto;
  nome: string;
  /** Disciplina a que o assunto pertence. Não aparece quando o tipo é "disciplina". */
  disciplina?: string;
  status?: StatusDoAssunto;
  onVoltar: () => void;
  onAbrirEmConteudos: () => void;
  /** Campo para anotar já neste assunto. */
  novaAnotacao?: ReactNode;
  duvidas: SecaoDeAnotacoes;
  erros: SecaoDeAnotacoes;
  importantes: SecaoDeAnotacoes;
  tarefas: SecaoDeAnotacoes;
  /** "Todas por data": anotações agrupadas por dia. */
  todas: { total: number; dias: DiaDeAnotacoes[] };
  /** Seção aberta. Sem valor, o componente controla sozinho. */
  secaoAtiva?: SecaoDoAssunto;
  onMudarSecao?: (secao: SecaoDoAssunto) => void;
  /** Seção aberta ao entrar, quando "secaoAtiva" não é informada. Padrão: "duvidas". */
  secaoInicial?: SecaoDoAssunto;
  diasDeEstudo: DiaDeEstudo[];
  onAbrirDiario: (dia: string) => void;
  /** Espaço para o componente ApelidosDoAssunto. */
  apelidos?: ReactNode;
  /** Espaço para a seção "Conceitos deste assunto" e o que vem abaixo dela. */
  conceitos?: ReactNode;
  /** Trilha e atalhos abaixo do cabeçalho. */
  navegacao?: ReactNode;
  /** Estado de erro: detalhe opcional. */
  mensagemErro?: string;
  onTentarDeNovo?: () => void;
  className?: string;
}

const TIPOS: Record<TipoDeAssunto, string> = {
  disciplina: "Disciplina",
  topico: "Tópico",
  subtopico: "Subtópico",
};

const STATUS: Record<StatusDoAssunto, { rotulo: string; classe: string; ponto: string }> = {
  nao_estudado: {
    rotulo: "Não iniciado",
    classe: "border-border bg-background/60 text-foreground/60",
    ponto: "bg-foreground/35",
  },
  estudando: {
    rotulo: "Estudando",
    classe: "border-warning/35 bg-warning/10 text-warning",
    ponto: "bg-warning",
  },
  revisado: {
    rotulo: "Revisado",
    classe: "border-primary/35 bg-primary/10 text-primary",
    ponto: "bg-primary",
  },
  dominado: {
    rotulo: "Dominado",
    classe: "border-success/35 bg-success/10 text-success",
    ponto: "bg-success",
  },
};

const SECOES: {
  id: SecaoDoAssunto;
  rotulo: string;
  icone: LucideIcon;
  vazioTitulo: string;
  vazioTexto: string;
}[] = [
  {
    id: "duvidas",
    rotulo: "Dúvidas abertas",
    icone: CircleHelp,
    vazioTitulo: "Nenhuma dúvida aberta",
    vazioTexto: "As anotações marcadas como Dúvida neste assunto aparecem aqui.",
  },
  {
    id: "erros",
    rotulo: "Erros",
    icone: CircleX,
    vazioTitulo: "Nenhum erro registrado",
    vazioTexto: "As anotações marcadas como Errei neste assunto aparecem aqui.",
  },
  {
    id: "importantes",
    rotulo: "Importantes",
    icone: Star,
    vazioTitulo: "Nada marcado como importante",
    vazioTexto: "As anotações marcadas como Importante neste assunto aparecem aqui.",
  },
  {
    id: "tarefas",
    rotulo: "Tarefas",
    icone: ListTodo,
    vazioTitulo: "Nenhuma tarefa",
    vazioTexto: "As anotações marcadas como Tarefa neste assunto aparecem aqui.",
  },
  {
    id: "todas",
    rotulo: "Todas por data",
    icone: CalendarDays,
    vazioTitulo: "Nenhuma anotação ainda",
    vazioTexto: "Tudo o que você anotar neste assunto aparece aqui, separado por dia.",
  },
];

const ATIVIDADES: Record<AtividadeDoDia, { rotulo: string; classe: string }> = {
  estudo: { rotulo: "Estudo", classe: "border-primary/30 bg-primary/10 text-primary" },
  revisao: { rotulo: "Revisão", classe: "border-success/30 bg-success/10 text-success" },
  anotacao: { rotulo: "Anotação", classe: "border-border bg-surface-2/70 text-foreground/70" },
};

const ORDEM_ATIVIDADES: AtividadeDoDia[] = ["estudo", "revisao", "anotacao"];

const CLASSE_BOTAO_CONTORNO =
  "rounded-xl border-border bg-background shadow-none hover:bg-surface-2 hover:text-foreground";

function temConteudo(conteudo: ReactNode) {
  if (conteudo == null || conteudo === false || conteudo === "") return false;
  return !(Array.isArray(conteudo) && conteudo.length === 0);
}

function BotaoVoltar({ onVoltar }: { onVoltar: () => void }) {
  return (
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
  );
}

function EstadoVazio({
  icone: Icone,
  titulo,
  texto,
  compacto = false,
}: {
  icone: LucideIcon;
  titulo: string;
  texto: string;
  compacto?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-background/35 px-6 text-center",
        compacto ? "py-8" : "min-h-64 py-12",
      )}
      role="status"
    >
      <span className="grid h-11 w-11 place-items-center rounded-2xl bg-primary/10 text-primary">
        <Icone className="h-5 w-5" aria-hidden="true" />
      </span>
      <h3 className="mt-3 font-display text-base font-semibold text-foreground">{titulo}</h3>
      <p className="mt-1 max-w-md text-sm leading-relaxed text-foreground/55">{texto}</p>
    </div>
  );
}

function Esqueleto({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-full bg-foreground/10", className)} />;
}

function DiasEmQueEstudou({
  dias,
  onAbrirDiario,
}: {
  dias: DiaDeEstudo[];
  onAbrirDiario: (dia: string) => void;
}) {
  const tituloId = useId();

  return (
    <section className="rf-card overflow-hidden" aria-labelledby={tituloId}>
      <header className="flex items-center justify-between gap-3 px-5 pb-3 pt-5">
        <h2
          id={tituloId}
          className="flex items-center gap-2 font-display text-base font-semibold text-foreground"
        >
          <CalendarCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          Dias em que estudou
        </h2>
        <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-foreground/10 px-2 py-0.5 text-[11px] tabular-nums text-foreground/65">
          {dias.length}
        </span>
      </header>

      {dias.length === 0 ? (
        <p className="mx-5 mb-5 rounded-xl border border-dashed border-border bg-background/35 px-3.5 py-3 text-xs leading-relaxed text-foreground/55">
          Nenhum dia registrado ainda. Os dias de estudo, revisão e anotação deste assunto aparecem
          aqui.
        </p>
      ) : (
        <ul className="max-h-80 divide-y divide-border/70 overflow-y-auto border-t border-border/70">
          {dias.map((dia) => (
            <li key={dia.dia} className="flex items-center gap-3 px-5 py-3">
              <div className="min-w-0 flex-1">
                <time dateTime={dia.dia} className="block text-sm font-medium text-foreground/85">
                  {dia.titulo}
                </time>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {ORDEM_ATIVIDADES.filter((atividade) => dia.atividades.includes(atividade)).map(
                    (atividade) => (
                      <span
                        key={atividade}
                        className={cn(
                          "rounded-full border px-2 py-0.5 text-[10px] font-medium",
                          ATIVIDADES[atividade].classe,
                        )}
                      >
                        {ATIVIDADES[atividade].rotulo}
                      </span>
                    ),
                  )}
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onAbrirDiario(dia.dia)}
                aria-label={`Abrir diário de ${dia.titulo}`}
                title="Abrir o diário deste dia"
                className="h-8 shrink-0 gap-1 rounded-lg px-2 text-xs text-foreground/60 hover:bg-primary/10 hover:text-primary"
              >
                Diário
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function TodasPorData({ dias }: { dias: DiaDeAnotacoes[] }) {
  return (
    <div className="space-y-3">
      {dias.map((dia, indice) => (
        <Collapsible
          key={dia.dia}
          defaultOpen={indice === 0}
          className="group/dia rounded-xl border border-border/70 bg-background/35"
        >
          <CollapsibleTrigger className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left transition-colors hover:bg-surface-2/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <CalendarDays className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <time dateTime={dia.dia} className="min-w-0 flex-1 text-sm font-semibold">
              {dia.titulo}
            </time>
            <span className="text-xs tabular-nums text-foreground/55">
              {dia.total} {dia.total === 1 ? "anotação" : "anotações"}
            </span>
            <ChevronDown
              className="h-4 w-4 shrink-0 text-foreground/45 transition-transform group-data-[state=open]/dia:rotate-180"
              aria-hidden="true"
            />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="space-y-4 px-4 pb-4 pt-1">{dia.anotacoes}</div>
          </CollapsibleContent>
        </Collapsible>
      ))}
    </div>
  );
}

export function PaginaDoAssunto({
  estado = "pronta",
  tipo,
  nome,
  disciplina,
  status,
  onVoltar,
  onAbrirEmConteudos,
  novaAnotacao,
  duvidas,
  erros,
  importantes,
  tarefas,
  todas,
  secaoAtiva,
  onMudarSecao,
  secaoInicial = "duvidas",
  diasDeEstudo,
  onAbrirDiario,
  apelidos,
  conceitos,
  navegacao,
  mensagemErro,
  onTentarDeNovo,
  className,
}: PaginaDoAssuntoProps) {
  const baseId = useId();
  const [secaoInterna, setSecaoInterna] = useState<SecaoDoAssunto>(secaoInicial);
  const secao = secaoAtiva ?? secaoInterna;
  const dadosDaSecao = SECOES.find((item) => item.id === secao) ?? SECOES[0];

  const totais: Record<SecaoDoAssunto, number> = {
    duvidas: duvidas.total,
    erros: erros.total,
    importantes: importantes.total,
    tarefas: tarefas.total,
    todas: todas.total,
  };
  const anotacoesPorSecao: Record<Exclude<SecaoDoAssunto, "todas">, ReactNode> = {
    duvidas: duvidas.anotacoes,
    erros: erros.anotacoes,
    importantes: importantes.anotacoes,
    tarefas: tarefas.anotacoes,
  };

  function mudarSecao(proxima: SecaoDoAssunto) {
    setSecaoInterna(proxima);
    onMudarSecao?.(proxima);
  }

  if (estado === "erro" || estado === "inexistente") {
    const inexistente = estado === "inexistente";
    const Icone = inexistente ? FileX : CircleAlert;

    return (
      <div className={cn("space-y-4", className)}>
        <BotaoVoltar onVoltar={onVoltar} />
        <section
          className="rf-card flex min-h-80 flex-col items-center justify-center px-6 py-14 text-center"
          role={inexistente ? "status" : "alert"}
        >
          <span
            className={cn(
              "grid h-12 w-12 place-items-center rounded-2xl",
              inexistente
                ? "bg-foreground/10 text-foreground/60"
                : "bg-destructive/10 text-destructive",
            )}
          >
            <Icone className="h-6 w-6" aria-hidden="true" />
          </span>
          <h1 className="mt-4 font-display text-xl font-semibold text-foreground">
            {inexistente ? "Este assunto não existe mais" : "Não foi possível abrir este assunto"}
          </h1>
          <p className="mt-1 max-w-md text-sm leading-relaxed text-foreground/60">
            {inexistente
              ? "Ele pode ter sido excluído em Conteúdos. Volte e escolha outro assunto."
              : (mensagemErro ?? "Tente de novo em instantes.")}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {inexistente ? (
              <Button type="button" onClick={onAbrirEmConteudos} className="rounded-xl shadow-none">
                <BookOpen aria-hidden="true" />
                Abrir Conteúdos
              </Button>
            ) : (
              <Button type="button" onClick={onTentarDeNovo} className="rounded-xl shadow-none">
                <RotateCw aria-hidden="true" />
                Tentar de novo
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              onClick={onVoltar}
              className={CLASSE_BOTAO_CONTORNO}
            >
              Voltar
            </Button>
          </div>
        </section>
      </div>
    );
  }

  if (estado === "carregando") {
    return (
      <div className={cn("@container space-y-4", className)} role="status" aria-busy="true">
        <span className="sr-only">Carregando assunto</span>
        <BotaoVoltar onVoltar={onVoltar} />
        <div className="rf-card px-6 py-6" aria-hidden="true">
          <Esqueleto className="h-3 w-20" />
          <Esqueleto className="mt-3 h-8 w-7/12" />
          <Esqueleto className="mt-4 h-4 w-4/12" />
        </div>
        <div
          className="grid gap-4 @4xl:grid-cols-[minmax(0,1fr)_20rem] @4xl:items-start"
          aria-hidden="true"
        >
          <div className="space-y-4">
            <div className="rf-card p-5">
              <Esqueleto className="h-4 w-10/12" />
              <Esqueleto className="mt-3 h-4 w-6/12" />
            </div>
            <div className="rf-card p-5">
              <div className="flex gap-2">
                {[0, 1, 2, 3, 4].map((item) => (
                  <Esqueleto key={item} className="h-8 w-24" />
                ))}
              </div>
              {[0, 1].map((item) => (
                <div key={item} className="mt-4 rounded-xl border border-border bg-surface p-5">
                  <Esqueleto className="h-4 w-11/12" />
                  <Esqueleto className="mt-3 h-4 w-8/12" />
                  <Esqueleto className="mt-3 h-4 w-4/12" />
                </div>
              ))}
            </div>
          </div>
          <div className="rf-card p-5">
            <Esqueleto className="h-4 w-7/12" />
            {[0, 1, 2].map((item) => (
              <Esqueleto key={item} className="mt-4 h-4 w-10/12" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const statusAtual = status ? STATUS[status] : null;
  const IconeDaSecao = dadosDaSecao.icone;
  const secaoVazia =
    secao === "todas" ? todas.dias.length === 0 : !temConteudo(anotacoesPorSecao[secao]);

  return (
    <div className={cn("@container space-y-4", className)}>
      <header className="rf-card overflow-hidden">
        <div className="bg-surface/60 px-6 pb-6 pt-4">
          <div className="flex items-center justify-between gap-4">
            <BotaoVoltar onVoltar={onVoltar} />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onAbrirEmConteudos}
              className={cn(CLASSE_BOTAO_CONTORNO, "h-9 px-3.5")}
            >
              <BookOpen aria-hidden="true" />
              Abrir em Conteúdos
            </Button>
          </div>

          <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
            {TIPOS[tipo]}
          </p>
          <h1 className="mt-1 break-words font-display text-3xl font-bold tracking-tight text-foreground">
            {nome}
          </h1>
          {((disciplina && tipo !== "disciplina") || statusAtual) && (
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-foreground/60">
              {disciplina && tipo !== "disciplina" && (
                <span className="inline-flex min-w-0 items-center gap-2">
                  <BookOpen className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span className="sr-only">Disciplina:</span>
                  <span className="min-w-0 break-words">{disciplina}</span>
                </span>
              )}
              {statusAtual && (
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
                    statusAtual.classe,
                  )}
                >
                  <span className={cn("h-1.5 w-1.5 rounded-full", statusAtual.ponto)} aria-hidden />
                  <span className="sr-only">Status:</span>
                  {statusAtual.rotulo}
                </span>
              )}
            </div>
          )}
          {navegacao}
        </div>
      </header>

      <div className="grid gap-4 @4xl:grid-cols-[minmax(0,1fr)_20rem] @4xl:items-start">
        <div className="min-w-0 space-y-4">
          {novaAnotacao != null && <div>{novaAnotacao}</div>}

          {estado === "vazia" ? (
            <div className="rf-card p-5">
              <EstadoVazio
                icone={NotebookPen}
                titulo="Este assunto ainda não tem anotações"
                texto="Quando você anotar algo neste assunto, as dúvidas, os erros, os importantes e as tarefas ficam reunidos aqui."
              />
            </div>
          ) : (
            <section className="rf-card overflow-hidden" aria-label="Anotações do assunto">
              <div
                className="flex flex-wrap gap-2 border-b border-border bg-surface/60 px-5 py-4"
                role="tablist"
                aria-label="Seções do assunto"
              >
                {SECOES.map(({ id, rotulo, icone: Icone }) => {
                  const ativa = id === secao;
                  return (
                    <Button
                      key={id}
                      type="button"
                      variant="outline"
                      size="sm"
                      role="tab"
                      id={`${baseId}-aba-${id}`}
                      aria-selected={ativa}
                      aria-controls={`${baseId}-painel`}
                      onClick={() => mudarSecao(id)}
                      className={cn(
                        "h-8 gap-1.5 rounded-full border-border bg-background/50 px-3 text-xs shadow-none hover:bg-surface-2 hover:text-foreground",
                        ativa &&
                          "border-primary/45 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary",
                      )}
                    >
                      <Icone className="h-3.5 w-3.5" aria-hidden="true" />
                      {rotulo}
                      <span
                        className={cn(
                          "inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] tabular-nums",
                          ativa ? "bg-primary/15" : "bg-foreground/10",
                        )}
                      >
                        {totais[id]}
                      </span>
                    </Button>
                  );
                })}
              </div>

              <div
                id={`${baseId}-painel`}
                role="tabpanel"
                aria-labelledby={`${baseId}-aba-${secao}`}
                className="p-5"
              >
                <h2 className="mb-4 flex items-center gap-2 font-display text-lg font-semibold text-foreground">
                  <IconeDaSecao className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  {dadosDaSecao.rotulo}
                  <span className="text-sm font-normal tabular-nums text-foreground/50">
                    ({totais[secao]})
                  </span>
                </h2>

                {secaoVazia ? (
                  <EstadoVazio
                    icone={dadosDaSecao.icone}
                    titulo={dadosDaSecao.vazioTitulo}
                    texto={dadosDaSecao.vazioTexto}
                    compacto
                  />
                ) : secao === "todas" ? (
                  <TodasPorData dias={todas.dias} />
                ) : (
                  <div className="space-y-4">{anotacoesPorSecao[secao]}</div>
                )}
              </div>
            </section>
          )}
        </div>

        <aside className="min-w-0 space-y-4">
          <DiasEmQueEstudou dias={diasDeEstudo} onAbrirDiario={onAbrirDiario} />
          {conceitos}
          {apelidos}
        </aside>
      </div>
    </div>
  );
}
