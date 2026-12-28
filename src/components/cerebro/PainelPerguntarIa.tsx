import { useRef, type ReactNode, type RefObject } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpenCheck,
  CircleAlert,
  CircleHelp,
  FileX,
  Hourglass,
  Lightbulb,
  ListChecks,
  LoaderCircle,
  NotebookPen,
  RotateCw,
  Send,
  Settings,
  ShieldAlert,
  Sparkles,
  WifiOff,
  X,
  type LucideIcon,
} from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export type EstadoPerguntarIa =
  | "inicio"
  | "conferencia"
  | "carregando"
  | "resposta"
  | "sem_anotacoes"
  | "sem_internet"
  | "limite_diario"
  | "erro"
  | "nao_configurada";

export type AtalhoPerguntarIa = "tirar_duvida" | "explicar" | "resumir_anotacoes";

/** Anotação mostrada na conferência, antes do envio. */
export interface AnotacaoParaEnviar {
  id: string;
  /** Número usado para citar a anotação, ex.: 1, 2, 3. */
  numero: number;
  /** Data já formatada, ex.: "18/12/2026". */
  data: string;
  /** Trecho do texto da anotação. */
  trecho: string;
}

/** Anotação citada na resposta. */
export interface FonteDaResposta {
  id: string;
  numero: number;
  /** Data já formatada, ex.: "18/12/2026". */
  data: string;
  /** Endereço da anotação. Sem valor, o link só chama "onAbrirAnotacao". */
  href?: string;
}

export interface RespostaDaIa {
  /** Parte da resposta baseada nas anotações. Mostrada como texto comum. */
  texto: string;
  /** Anotações de onde a resposta veio. */
  fontes: FonteDaResposta[];
  /** Parte que não veio das anotações. Sem valor, o bloco não aparece. */
  conhecimentoGeral?: string;
}

export interface PainelPerguntarIaProps {
  aberto: boolean;
  /** Chamado ao fechar no X, ao clicar fora ou ao apertar Esc. */
  onFechar: () => void;
  nomeDoAssunto: string;
  estado: EstadoPerguntarIa;

  /** Texto do campo de pergunta. */
  pergunta: string;
  onMudarPergunta: (valor: string) => void;
  /** Início: clique em um dos atalhos. */
  onEscolherAtalho: (atalho: AtalhoPerguntarIa) => void;
  /** Início: seguir para a conferência. */
  onContinuar: () => void;

  /** Conferência: anotações que serão enviadas. */
  anotacoes?: AnotacaoParaEnviar[];
  onEnviar: () => void;
  onVoltar: () => void;

  /** Carregando. */
  onCancelar: () => void;

  /** Resposta. */
  resposta?: RespostaDaIa;
  onAbrirAnotacao?: (id: string) => void;
  onNovaPergunta: () => void;

  /** Erro: detalhe opcional. */
  mensagemErro?: string;
  onTentarNovamente: () => void;

  className?: string;
  /** Referência do campo de pergunta (usada pelo ditado). */
  campoRef?: RefObject<HTMLTextAreaElement | null>;
  /** Botão extra abaixo do campo (ditado por voz). */
  acaoDoCampo?: ReactNode;
  /** Conferência: quantas anotações ficaram de fora por causa do limite. */
  foraDoLimite?: number;
}

const ATALHOS: { id: AtalhoPerguntarIa; rotulo: string; icone: LucideIcon }[] = [
  { id: "tirar_duvida", rotulo: "Tirar dúvida", icone: CircleHelp },
  { id: "explicar", rotulo: "Explicar", icone: Lightbulb },
  { id: "resumir_anotacoes", rotulo: "Resumir minhas anotações", icone: ListChecks },
];

const CLASSE_BOTAO_CONTORNO =
  "rounded-xl border-border bg-background shadow-none hover:bg-surface-2 hover:text-foreground";
const CLASSE_BOTAO_PRINCIPAL = "rounded-xl font-semibold shadow-none";
const CLASSE_ROTULO = "text-[10px] font-semibold uppercase tracking-wider text-foreground/45";

function Aviso({
  icone: Icone,
  titulo,
  texto,
  tom = "neutro",
  children,
}: {
  icone: LucideIcon;
  titulo: string;
  texto: string;
  tom?: "neutro" | "atencao" | "erro";
  children?: ReactNode;
}) {
  return (
    <div
      className="flex min-h-64 flex-col items-center justify-center rounded-xl border border-dashed border-border bg-background/35 px-6 py-12 text-center"
      role={tom === "erro" ? "alert" : "status"}
    >
      <span
        className={cn(
          "grid h-11 w-11 place-items-center rounded-2xl",
          tom === "neutro" && "bg-primary/10 text-primary",
          tom === "atencao" && "bg-warning/10 text-warning",
          tom === "erro" && "bg-destructive/10 text-destructive",
        )}
      >
        <Icone className="h-5 w-5" aria-hidden="true" />
      </span>
      <h3 className="mt-3 font-display text-base font-semibold text-foreground">{titulo}</h3>
      <p className="mt-1 max-w-sm break-words text-sm leading-relaxed text-foreground/55">
        {texto}
      </p>
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}

function SeloDaAnotacao({ numero }: { numero: number }) {
  return (
    <span className="inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 px-1.5 text-[11px] font-semibold tabular-nums text-primary">
      {numero}
    </span>
  );
}

export function PainelPerguntarIa({
  aberto,
  onFechar,
  nomeDoAssunto,
  estado,
  pergunta,
  onMudarPergunta,
  onEscolherAtalho,
  onContinuar,
  anotacoes = [],
  onEnviar,
  onVoltar,
  onCancelar,
  resposta,
  onAbrirAnotacao,
  onNovaPergunta,
  mensagemErro,
  onTentarNovamente,
  className,
  campoRef,
  acaoDoCampo,
  foraDoLimite = 0,
}: PainelPerguntarIaProps) {
  const campoInterno = useRef<HTMLTextAreaElement>(null);
  const campo = campoRef ?? campoInterno;
  const temPergunta = pergunta.trim().length > 0;

  let corpo: ReactNode = null;
  let rodape: ReactNode = null;

  if (estado === "inicio") {
    corpo = (
      <form
        id="form-perguntar-ia"
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (temPergunta) onContinuar();
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="campo-perguntar-ia">Sua pergunta</Label>
          <Textarea
            id="campo-perguntar-ia"
            ref={campo}
            value={pergunta}
            onChange={(e) => onMudarPergunta(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && temPergunta) {
                e.preventDefault();
                onContinuar();
              }
            }}
            placeholder="Escreva o que você quer saber sobre este assunto"
            rows={5}
            className="min-h-32 resize-none rounded-xl border-border bg-surface shadow-none"
          />
          <p className="text-xs text-foreground/50">
            A IA responde com base nas suas anotações deste assunto.
          </p>
          {acaoDoCampo}
        </div>

        <div className="space-y-2">
          <p className={CLASSE_ROTULO}>Atalhos</p>
          <div className="flex flex-wrap gap-2">
            {ATALHOS.map(({ id, rotulo, icone: Icone }) => (
              <Button
                key={id}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onEscolherAtalho(id)}
                className="rounded-full border-border bg-background/50 text-foreground/75 shadow-none hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
              >
                <Icone aria-hidden="true" />
                {rotulo}
              </Button>
            ))}
          </div>
        </div>
      </form>
    );
    rodape = (
      <Button
        type="submit"
        form="form-perguntar-ia"
        disabled={!temPergunta}
        className={CLASSE_BOTAO_PRINCIPAL}
      >
        Continuar
      </Button>
    );
  } else if (estado === "conferencia") {
    corpo = (
      <div className="space-y-5">
        <section className="space-y-2">
          <h3 className={CLASSE_ROTULO}>Sua pergunta</h3>
          <p className="whitespace-pre-wrap break-words rounded-xl border border-border bg-surface px-4 py-3 text-sm leading-relaxed text-foreground">
            {pergunta}
          </p>
        </section>

        <section className="space-y-2">
          <h3 className={CLASSE_ROTULO}>Anotações que serão enviadas ({anotacoes.length})</h3>
          <ul className="space-y-2">
            {anotacoes.map((a) => (
              <li
                key={a.id}
                className="flex gap-3 rounded-xl border border-border bg-surface px-3 py-3"
              >
                <SeloDaAnotacao numero={a.numero} />
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] text-foreground/50">
                    Anotação {a.numero} · {a.data}
                  </p>
                  <p className="mt-1 line-clamp-3 whitespace-pre-wrap break-words text-xs leading-relaxed text-foreground/80">
                    {a.trecho}
                  </p>
                </div>
              </li>
            ))}
          </ul>
          {foraDoLimite > 0 && (
            <p className="text-xs text-foreground/55">
              Ficaram de fora por causa do limite de tamanho: {foraDoLimite}.
            </p>
          )}
        </section>

        <Alert className="rounded-xl border-warning/40 bg-warning/10 [&>svg]:text-warning">
          <ShieldAlert className="h-4 w-4" aria-hidden="true" />
          <AlertDescription className="text-foreground/85">
            Estas anotações serão enviadas à Cloudflare. Não envie dados de pacientes.
          </AlertDescription>
        </Alert>
      </div>
    );
    rodape = (
      <>
        <Button
          type="button"
          variant="outline"
          onClick={onVoltar}
          className={CLASSE_BOTAO_CONTORNO}
        >
          <ArrowLeft aria-hidden="true" />
          Voltar
        </Button>
        <Button type="button" onClick={onEnviar} className={CLASSE_BOTAO_PRINCIPAL}>
          <Send aria-hidden="true" />
          Enviar
        </Button>
      </>
    );
  } else if (estado === "carregando") {
    corpo = (
      <div className="rf-card p-4" role="status">
        <div className="flex items-center gap-2 text-sm text-foreground/70">
          <LoaderCircle className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />A IA está
          lendo suas anotações...
        </div>
        <div className="mt-4 space-y-2" aria-hidden="true">
          <div className="h-3 w-4/5 animate-pulse rounded-full bg-foreground/10" />
          <div className="h-3 w-3/5 animate-pulse rounded-full bg-foreground/10" />
          <div className="h-3 w-2/3 animate-pulse rounded-full bg-foreground/10" />
          <div className="h-3 w-1/2 animate-pulse rounded-full bg-foreground/10" />
        </div>
      </div>
    );
    rodape = (
      <Button
        type="button"
        variant="outline"
        onClick={onCancelar}
        className={CLASSE_BOTAO_CONTORNO}
      >
        Cancelar
      </Button>
    );
  } else if (estado === "resposta") {
    const fontes = resposta?.fontes ?? [];
    const geral = resposta?.conhecimentoGeral?.trim();
    corpo = (
      <div className="space-y-5">
        {temPergunta && (
          <section className="space-y-2">
            <h3 className={CLASSE_ROTULO}>Sua pergunta</h3>
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground/70">
              {pergunta}
            </p>
          </section>
        )}

        <section className="space-y-2" aria-live="polite">
          <h3 className={CLASSE_ROTULO}>Resposta</h3>
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
            {resposta?.texto ?? ""}
          </p>
        </section>

        <section className="space-y-2">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <NotebookPen className="h-4 w-4 text-primary" aria-hidden="true" />
            De quais anotações veio
          </h3>
          {fontes.length > 0 ? (
            <ul className="space-y-2">
              {fontes.map((f) => {
                const classe =
                  "inline-flex shrink-0 items-center gap-1 rounded-sm text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";
                const conteudo = (
                  <>
                    Abrir anotação
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </>
                );
                const descricao = `Abrir anotação ${f.numero}, de ${f.data}`;
                return (
                  <li
                    key={f.id}
                    className="flex items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2.5"
                  >
                    <SeloDaAnotacao numero={f.numero} />
                    <p className="min-w-0 flex-1 truncate text-xs text-foreground/75">
                      Anotação {f.numero} · {f.data}
                    </p>
                    {f.href ? (
                      <a
                        href={f.href}
                        aria-label={descricao}
                        className={classe}
                        onClick={(e) => {
                          if (!onAbrirAnotacao) return;
                          e.preventDefault();
                          onAbrirAnotacao(f.id);
                        }}
                      >
                        {conteudo}
                      </a>
                    ) : (
                      <button
                        type="button"
                        aria-label={descricao}
                        className={cn(classe, "cursor-pointer")}
                        onClick={() => onAbrirAnotacao?.(f.id)}
                      >
                        {conteudo}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-xs leading-relaxed text-foreground/55">
              Nenhuma anotação foi usada nesta resposta.
            </p>
          )}
        </section>

        {geral && (
          <>
            <Separator className="bg-border" />
            <section className="rounded-xl border border-warning/35 bg-warning/10 p-4">
              <h3 className="flex items-start gap-1.5 text-sm font-semibold text-foreground">
                <BookOpenCheck
                  className="mt-0.5 h-4 w-4 shrink-0 text-warning"
                  aria-hidden="true"
                />
                Conhecimento geral da IA (confira em fonte oficial)
              </h3>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground/80">
                {geral}
              </p>
            </section>
          </>
        )}
      </div>
    );
    rodape = (
      <Button type="button" onClick={onNovaPergunta} className={CLASSE_BOTAO_PRINCIPAL}>
        <Sparkles aria-hidden="true" />
        Nova pergunta
      </Button>
    );
  } else if (estado === "sem_anotacoes") {
    corpo = (
      <Aviso
        icone={FileX}
        titulo="Sem anotações neste assunto"
        texto="A IA responde com base no que você anotou. Faça uma anotação neste assunto e volte para perguntar."
      />
    );
  } else if (estado === "sem_internet") {
    corpo = (
      <Aviso
        icone={WifiOff}
        tom="atencao"
        titulo="Sem internet"
        texto="Para perguntar à IA é preciso estar conectado. Suas anotações continuam salvas neste computador."
      />
    );
  } else if (estado === "limite_diario") {
    corpo = (
      <Aviso
        icone={Hourglass}
        tom="atencao"
        titulo="Limite diário atingido"
        texto="Você já usou todas as perguntas de hoje. Amanhã você pode perguntar de novo."
      />
    );
  } else if (estado === "erro") {
    corpo = (
      <Aviso
        icone={CircleAlert}
        tom="erro"
        titulo="Não foi possível obter a resposta"
        texto={mensagemErro || "Algo deu errado ao falar com a IA. Sua pergunta não foi perdida."}
      >
        <Button
          type="button"
          variant="outline"
          onClick={onTentarNovamente}
          className={CLASSE_BOTAO_CONTORNO}
        >
          <RotateCw aria-hidden="true" />
          Tentar novamente
        </Button>
      </Aviso>
    );
  } else {
    corpo = (
      <Aviso
        icone={Settings}
        titulo="IA ainda não configurada"
        texto="Este recurso ainda não está disponível na sua conta. Assim que a IA for configurada, você poderá perguntar por aqui."
      />
    );
  }

  return (
    <Sheet open={aberto} onOpenChange={(abrir) => !abrir && onFechar()}>
      <SheetContent
        side="right"
        onOpenAutoFocus={(e) => {
          if (!campo.current) return;
          e.preventDefault();
          campo.current.focus();
        }}
        className={cn(
          "flex w-[460px] max-w-full flex-col gap-0 overflow-hidden border-border p-0 shadow-elevated sm:max-w-[460px] [&>button]:hidden",
          className,
        )}
      >
        <header className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <SheetTitle className="truncate font-display text-base font-bold" title={nomeDoAssunto}>
              {nomeDoAssunto}
            </SheetTitle>
            <SheetDescription className="truncate text-[11px] text-foreground/50">
              Perguntar à IA sobre este assunto
            </SheetDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onFechar}
            className="h-8 w-8 shrink-0 rounded-lg text-foreground/50 hover:bg-surface-2 hover:text-foreground"
            aria-label="Fechar painel Perguntar à IA"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-4" aria-busy={estado === "carregando"}>
          {corpo}
        </div>

        {rodape && (
          <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-border bg-background px-4 py-3">
            {rodape}
          </footer>
        )}
      </SheetContent>
    </Sheet>
  );
}
