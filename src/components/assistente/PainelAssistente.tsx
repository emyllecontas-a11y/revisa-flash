import {
  Check,
  CheckCircle2,
  CircleAlert,
  Clock3,
  LoaderCircle,
  MessageCircleQuestion,
  Mic,
  SendHorizontal,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type EstadoAssistente =
  | "parado"
  | "ouvindo"
  | "entendendo"
  | "respondendo"
  | "erro"
  | "carregando-dados"
  | "nada-pendente"
  | "nao-entendido";

export interface ProximaAtividade {
  horario: string;
  nome: string;
}

export interface PainelAssistenteProps {
  opcoes: { id: string; rotulo: string }[];
  onOpcao: (id: string) => void;
  mudo: boolean;
  onAlternarSom: () => void;
  vozOffline: "oculta" | "baixar" | "baixando" | "desligada" | "ligada";
  onVozOffline: () => void;
  estado: EstadoAssistente;
  transcricao: string;
  resposta: string;
  proximas: ProximaAtividade[];
  offline: boolean;
  mensagemErro: string;
  mostrarAviso: boolean;
  valorTexto: string;
  onMudarTexto: (valor: string) => void;
  onEnviar: () => void;
  onMicrofone: () => void;
  onExemplo: (exemplo: string) => void;
  onFecharAviso: () => void;
  onFechar: () => void;
  /** Aviso, pergunta ou cartão da anotação. */
  anotacao?: ReactNode;
  /** Há uma pergunta "O que devo anotar?" aberta: ela mostra o próprio "ouvindo". */
  perguntandoAnotacao?: boolean;
}

const EXEMPLOS = ["Bom dia", "Começar minhas revisões", "Abrir meu calendário"];

export function PainelAssistente({
  opcoes,
  onOpcao,
  mudo,
  onAlternarSom,
  vozOffline,
  onVozOffline,
  estado,
  transcricao,
  resposta,
  proximas,
  offline,
  mensagemErro,
  mostrarAviso,
  valorTexto,
  onMudarTexto,
  onEnviar,
  onMicrofone,
  onExemplo,
  onFecharAviso,
  onFechar,
  anotacao,
  perguntandoAnotacao = false,
}: PainelAssistenteProps) {
  const ouvindo = estado === "ouvindo";

  return (
    <aside
      id="painel-assistente"
      aria-label="Assistente"
      className="fixed right-0 top-[68px] z-40 flex h-[calc(100dvh-68px)] w-full flex-col overflow-hidden border-l border-border bg-background shadow-elevated sm:w-[390px]"
    >
      <header className="flex h-16 shrink-0 items-center justify-between border-b border-border px-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold">Assistente</h2>
            <p className="truncate text-[11px] text-foreground/50">Seu dia, em uma conversa</p>
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onAlternarSom}
          className="ml-auto mr-1 h-8 w-8 shrink-0 rounded-lg text-foreground/50 hover:bg-surface-2 hover:text-foreground"
          aria-label={mudo ? "Ligar o som" : "Silenciar"}
          title={mudo ? "Ligar o som" : "Silenciar"}
        >
          {mudo ? <VolumeX className="h-4 w-4" aria-hidden="true" /> : <Volume2 className="h-4 w-4" aria-hidden="true" />}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onFechar}
          className="h-8 w-8 shrink-0 rounded-lg text-foreground/50 hover:bg-surface-2 hover:text-foreground"
          aria-label="Fechar assistente"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </header>

      <div className="flex-1 overflow-y-auto">
        <div className="space-y-4 p-4">
          {mostrarAviso && (
            <div className="rounded-xl border border-warning/30 bg-warning/10 p-3" role="note">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs leading-relaxed text-foreground/75">
                    Ao usar a voz, o navegador pode enviar o áudio a um servidor do fabricante.
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={onFecharAviso}
                    className="mt-2 h-7 rounded-full px-3 text-xs text-primary hover:bg-primary/10 hover:text-primary"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Entendi
                  </Button>
                </div>
              </div>
            </div>
          )}

          {offline && (
            <div className="flex items-start gap-2.5 rounded-xl border border-border bg-surface p-3" role="status">
              <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <p className="text-xs leading-relaxed text-foreground/70">
                Você está offline. O assistente está respondendo <strong className="font-semibold text-foreground">com os dados salvos neste computador</strong>.
              </p>
            </div>
          )}

          <div className="space-y-4" aria-live="polite">
            {transcricao.trim() && (
              <div className="rounded-xl border border-primary/20 bg-primary/10 px-3.5 py-3">
                <p className="text-xs leading-relaxed text-foreground/80">
                  <span className="font-semibold text-primary">Entendi: </span>
                  {transcricao}
                </p>
              </div>
            )}

            {estado === "parado" && !resposta && !anotacao && (
              <div className="rounded-xl border border-border bg-surface p-4">
                <p className="text-sm font-semibold">Olá! Como posso ajudar?</p>
                <p className="mt-1 text-xs leading-relaxed text-foreground/55">
                  Pergunte sobre seu dia ou escolha um dos exemplos abaixo.
                </p>
              </div>
            )}

            {ouvindo && !perguntandoAnotacao && (
              <div className="rounded-xl border border-primary/40 bg-primary/10 p-4" role="status">
                <div className="flex items-center gap-3">
                  <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
                    <Mic className="h-4 w-4" aria-hidden="true" />
                    <span className="absolute inset-0 animate-ping rounded-full border border-primary/60" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-primary">Ouvindo...</p>
                    <p className="mt-0.5 text-xs text-foreground/60">Fale naturalmente. Toque no microfone para parar.</p>
                  </div>
                </div>
                <div className="mt-3 flex h-5 items-center justify-center gap-1" aria-hidden="true">
                  {[12, 20, 10, 16, 8, 18, 12].map((altura, indice) => (
                    <span
                      key={indice}
                      className="w-1 animate-pulse rounded-full bg-primary"
                      style={{ height: `${altura}px`, animationDelay: `${indice * 90}ms` }}
                    />
                  ))}
                </div>
              </div>
            )}

            {estado === "entendendo" && (
              <div className="flex items-center gap-3 rounded-xl border border-border bg-surface p-4" role="status">
                <LoaderCircle className="h-5 w-5 shrink-0 animate-spin text-primary" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold">Entendendo...</p>
                  <p className="mt-0.5 text-xs text-foreground/55">Só um instante enquanto organizo seu pedido.</p>
                </div>
              </div>
            )}

            {estado === "respondendo" && !resposta && (
              <div className="flex items-center gap-3 rounded-xl border border-border bg-surface p-4" role="status">
                <LoaderCircle className="h-5 w-5 shrink-0 animate-spin text-primary" aria-hidden="true" />
                <p className="text-sm font-semibold">Preparando sua resposta...</p>
              </div>
            )}

            {estado === "carregando-dados" && (
              <div className="rounded-xl border border-border bg-surface p-4" role="status">
                <div className="flex items-center gap-2">
                  <LoaderCircle className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
                  <p className="text-sm font-semibold">Carregando seus dados...</p>
                </div>
                <div className="mt-4 space-y-2" aria-hidden="true">
                  <div className="h-3 w-4/5 animate-pulse rounded-full bg-foreground/10" />
                  <div className="h-3 w-3/5 animate-pulse rounded-full bg-foreground/10" />
                  <div className="h-3 w-2/3 animate-pulse rounded-full bg-foreground/10" />
                </div>
              </div>
            )}

            {estado === "erro" && (
              <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4" role="alert">
                <div className="flex items-start gap-3">
                  <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-semibold text-destructive">Não foi possível concluir</p>
                    <p className="mt-1 text-xs leading-relaxed text-foreground/70">
                      {mensagemErro || "O acesso ao microfone foi negado. Você ainda pode escrever sua pergunta abaixo."}
                    </p>
                    <p className="mt-2 text-xs font-medium text-foreground/70">O campo de texto continua disponível.</p>
                  </div>
                </div>
              </div>
            )}

            {estado === "nada-pendente" && (
              <div className="rounded-xl border border-success/30 bg-success/10 p-4 text-center" role="status">
                <CheckCircle2 className="mx-auto h-8 w-8 text-success" aria-hidden="true" />
                <p className="mt-2 text-sm font-semibold">Nada pendente por aqui</p>
                <p className="mt-1 text-xs leading-relaxed text-foreground/60">Você está em dia com suas atividades.</p>
              </div>
            )}

            {estado === "nao-entendido" && (
              <div className="rounded-xl border border-border bg-surface p-4" role="status">
                <div className="flex items-start gap-3">
                  <MessageCircleQuestion className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-semibold">Não entendi essa frase</p>
                    <p className="mt-1 text-xs leading-relaxed text-foreground/60">
                      Tente reformular seu pedido ou escolha um exemplo abaixo.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {anotacao}

            {resposta && (
              <div className="rounded-xl border border-border bg-surface p-4">
                <p className="text-sm leading-relaxed text-foreground/85">{resposta}</p>
              </div>
            )}

            {opcoes.length > 0 && (
              <div className="flex flex-col gap-2">
                {opcoes.map((opcao) => (
                  <button
                    key={opcao.id}
                    type="button"
                    onClick={() => onOpcao(opcao.id)}
                    className="rounded-xl border border-primary/40 bg-primary/10 px-3.5 py-2.5 text-left text-sm transition-colors hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {opcao.rotulo}
                  </button>
                ))}
              </div>
            )}

            {proximas.length > 0 && (
              <section aria-labelledby="proximas-atividades">
                <h3 id="proximas-atividades" className="mb-2 text-xs font-semibold uppercase tracking-wider text-foreground/45">
                  Próximas atividades
                </h3>
                <ul className="space-y-2">
                  {proximas.slice(0, 3).map((atividade, indice) => (
                    <li
                      key={`${atividade.horario}-${atividade.nome}-${indice}`}
                      className="flex items-center gap-3 rounded-xl border border-border bg-surface px-3.5 py-3"
                    >
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                        <Clock3 className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-primary">{atividade.horario}</p>
                        <p className="truncate text-sm text-foreground/80">{atividade.nome}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          <section aria-labelledby="exemplos-assistente">
            <h3 id="exemplos-assistente" className="mb-2 text-xs font-semibold uppercase tracking-wider text-foreground/45">
              {estado === "nao-entendido" ? "Tente uma destas opções" : "Experimente um exemplo"}
            </h3>
            <div className="flex flex-col gap-2">
              {EXEMPLOS.map((exemplo) => (
                <button
                  key={exemplo}
                  type="button"
                  onClick={() => onExemplo(exemplo)}
                  className="rounded-xl border border-border bg-surface px-3.5 py-2.5 text-left text-xs text-foreground/70 transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {exemplo}
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>

      <form
        className="shrink-0 border-t border-border bg-background p-4"
        onSubmit={(evento) => {
          evento.preventDefault();
          onEnviar();
        }}
      >
        <div className="flex items-center gap-2">
          <Input
            value={valorTexto}
            onChange={(evento) => onMudarTexto(evento.target.value)}
            placeholder="Escreva para o assistente..."
            aria-label="Mensagem para o assistente"
            className="h-10 min-w-0 rounded-xl bg-surface px-3.5 text-sm"
          />
          <Button
            type="submit"
            size="icon"
            disabled={!valorTexto.trim()}
            className="h-10 w-10 shrink-0 rounded-xl"
            aria-label="Enviar mensagem"
          >
            <SendHorizontal className="h-4 w-4" aria-hidden="true" />
          </Button>
          <button
            type="button"
            onClick={onMicrofone}
            aria-label={ouvindo ? "Parar de ouvir" : "Usar microfone"}
            aria-pressed={ouvindo}
            title={ouvindo ? "Parar de ouvir" : "Usar microfone"}
            className={cn(
              "relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              ouvindo
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-surface text-foreground/60 hover:bg-surface-2 hover:text-foreground",
            )}
          >
            <Mic className="h-4 w-4" aria-hidden="true" />
            {ouvindo && (
              <span className="absolute -right-1 -top-1 h-2.5 w-2.5 animate-pulse rounded-full bg-destructive ring-2 ring-background" aria-hidden="true" />
            )}
          </button>
        </div>
        {vozOffline !== "oculta" && (
          <button
            type="button"
            onClick={onVozOffline}
            disabled={vozOffline === "baixando"}
            aria-pressed={vozOffline === "ligada"}
            className="mt-2 text-xs text-foreground/55 hover:text-foreground disabled:opacity-60"
          >
            {vozOffline === "baixar" && "Baixar voz offline neste computador"}
            {vozOffline === "baixando" && "Baixando voz offline..."}
            {vozOffline === "desligada" && "Voz offline neste computador: desligada"}
            {vozOffline === "ligada" && "Voz offline neste computador: ligada"}
          </button>
        )}
      </form>
    </aside>
  );
}
