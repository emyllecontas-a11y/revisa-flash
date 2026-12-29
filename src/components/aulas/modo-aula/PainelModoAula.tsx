import { useId, useState, type ReactNode } from "react";
import {
  Check,
  CircleAlert,
  CirclePause,
  Headphones,
  Mic,
  MicOff,
  MonitorX,
  Pencil,
  RotateCw,
  Sparkles,
  Square,
  Trash2,
  WifiOff,
  X,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useRecursosDesktop } from "@/hooks/useRecursosDesktop";
import { cn } from "@/lib/utils";

export type SituacaoModoAula =
  | "parado"
  | "ouvindo"
  | "sem_internet"
  | "microfone_bloqueado"
  | "sem_suporte"
  | "erro_ao_salvar";

export interface AnotacaoDaAula {
  id: string;
  /** Horário já formatado, ex.: "12:34" (ponto da aula) ou "14:05" (hora do dia). */
  horario: string;
  texto: string;
}

export interface PainelModoAulaProps {
  aberto: boolean;
  onFechar: () => void;
  tituloDaAula: string;
  situacao: SituacaoModoAula;

  /** Botão grande, quando está parado. */
  onComecar: () => void;
  /** Botão grande, quando está ouvindo. */
  onParar: () => void;

  /** Trecho que está sendo reconhecido agora. Só aparece na situação "ouvindo". */
  trechoAtual?: string;

  /** Anotações desta aula, na ordem em que devem aparecer. */
  anotacoes: AnotacaoDaAula[];
  /** O microfone está ligado (vale também quando há erro ao salvar). */
  microfoneLigado?: boolean;
  /** Aviso mostrado acima das anotações (ex.: sobre a pontuação por IA). */
  aviso?: ReactNode;
  /** Painel largo, para ficar embaixo do vídeo (modo teatro). */
  horizontal?: boolean;
  /** Chamado ao salvar a edição de uma anotação. */
  onEditarAnotacao: (id: string, novoTexto: string) => void;
  /** Chamado depois que a aluna confirma a exclusão. */
  onExcluirAnotacao: (id: string) => void;

  /** Situação "erro_ao_salvar": se vier, aparece o botão "Tentar salvar de novo". */
  onTentarSalvarDeNovo?: () => void;

  className?: string;

  /** Assistente dentro da aula. Sem isto, o painel fica como antes. */
  assistente?: {
    /** A chave "Assistente de voz estendido" está ligada. */
    disponivel: boolean;
    ligado: boolean;
    situacao: string;
    onAlternar: () => void;
    cartao?: ReactNode;
  };
}

type Tom = "neutro" | "ativo" | "atencao" | "erro";

const SITUACOES: Record<
  SituacaoModoAula,
  { icone: LucideIcon; titulo: string; detalhe: string; tom: Tom; podeComecar: boolean }
> = {
  parado: {
    icone: CirclePause,
    titulo: "Parado",
    detalhe: "O microfone está desligado.",
    tom: "neutro",
    podeComecar: true,
  },
  ouvindo: {
    icone: Mic,
    titulo: "Ouvindo",
    detalhe: "O que você falar vira anotação.",
    tom: "ativo",
    podeComecar: true,
  },
  sem_internet: {
    icone: WifiOff,
    titulo: "Sem internet",
    detalhe: "As anotações por voz precisam de conexão. Tente de novo quando ela voltar.",
    tom: "atencao",
    podeComecar: false,
  },
  microfone_bloqueado: {
    icone: MicOff,
    titulo: "Microfone bloqueado",
    detalhe: "Libere o microfone para este site nas permissões do navegador.",
    tom: "atencao",
    podeComecar: false,
  },
  sem_suporte: {
    icone: MonitorX,
    titulo: "Navegador sem suporte",
    detalhe: "Este navegador não reconhece voz. Tente no Chrome ou no Edge.",
    tom: "atencao",
    podeComecar: false,
  },
  erro_ao_salvar: {
    icone: CircleAlert,
    titulo: "Erro ao salvar",
    detalhe: "A última anotação não foi salva.",
    tom: "erro",
    podeComecar: true,
  },
};

const CLASSE_ROTULO = "text-[10px] font-semibold uppercase tracking-wider text-foreground/45";
const CLASSE_BOTAO_CONTORNO =
  "rounded-lg border-border bg-background shadow-none hover:bg-surface-2 hover:text-foreground";
const CLASSE_BOTAO_ICONE =
  "h-7 w-7 rounded-lg text-foreground/50 hover:bg-surface-2 hover:text-foreground";

function ItemDaAnotacao({
  anotacao,
  onEditar,
  onExcluir,
}: {
  anotacao: AnotacaoDaAula;
  onEditar: (id: string, novoTexto: string) => void;
  onExcluir: (id: string) => void;
}) {
  const [modo, setModo] = useState<"ver" | "editar" | "excluir">("ver");
  const [rascunho, setRascunho] = useState(anotacao.texto);
  const idCampo = useId();
  const podeSalvar = rascunho.trim().length > 0;

  const salvar = () => {
    if (!podeSalvar) return;
    const texto = rascunho.trim();
    if (texto !== anotacao.texto) onEditar(anotacao.id, texto);
    setModo("ver");
  };

  return (
    <li className="group rounded-xl border border-border bg-background/50 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-primary">
          {anotacao.horario}
        </span>
        {modo === "ver" && (
          <div className="flex items-center gap-0.5 opacity-60 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={CLASSE_BOTAO_ICONE}
              aria-label={`Editar a anotação das ${anotacao.horario}`}
              title="Editar"
              onClick={() => {
                setRascunho(anotacao.texto);
                setModo("editar");
              }}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={cn(CLASSE_BOTAO_ICONE, "hover:bg-destructive/10 hover:text-destructive")}
              aria-label={`Excluir a anotação das ${anotacao.horario}`}
              title="Excluir"
              onClick={() => setModo("excluir")}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        )}
      </div>

      {modo === "editar" ? (
        <div className="mt-2 space-y-2">
          <label htmlFor={idCampo} className="sr-only">
            Texto da anotação
          </label>
          <Textarea
            id={idCampo}
            autoFocus
            value={rascunho}
            rows={3}
            onChange={(e) => setRascunho(e.target.value)}
            onKeyDown={(e) => {
              // Não deixa as teclas chegarem aos atalhos do vídeo.
              e.stopPropagation();
              if (e.key === "Escape") setModo("ver");
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) salvar();
            }}
            className="resize-none rounded-lg border-border bg-background text-sm shadow-none"
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className={CLASSE_BOTAO_CONTORNO}
              onClick={() => setModo("ver")}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              className="rounded-lg font-semibold shadow-none"
              disabled={!podeSalvar}
              onClick={salvar}
            >
              <Check aria-hidden="true" />
              Salvar
            </Button>
          </div>
        </div>
      ) : (
        <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground/85">
          {anotacao.texto}
        </p>
      )}

      {modo === "excluir" && (
        <div
          role="alertdialog"
          aria-label="Confirmar exclusão"
          className="mt-3 rounded-lg border border-destructive/30 bg-destructive/10 p-2.5"
        >
          <p className="text-xs font-medium text-foreground/85">
            Excluir esta anotação? Não dá para desfazer.
          </p>
          <div className="mt-2 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              autoFocus
              className={CLASSE_BOTAO_CONTORNO}
              onClick={() => setModo("ver")}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="rounded-lg font-semibold shadow-none"
              onClick={() => onExcluir(anotacao.id)}
            >
              <Trash2 aria-hidden="true" />
              Excluir
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

/**
 * Painel lateral do Modo aula. Fica no fluxo da página, ao lado do vídeo:
 * não usa fundo escuro, não flutua por cima do player e não prende o foco,
 * então os controles do vídeo continuam funcionando. Só aparece no computador.
 */
export function PainelModoAula({
  aberto,
  onFechar,
  tituloDaAula,
  situacao,
  onComecar,
  onParar,
  trechoAtual = "",
  microfoneLigado = false,
  aviso,
  horizontal = false,
  anotacoes,
  onEditarAnotacao,
  onExcluirAnotacao,
  onTentarSalvarDeNovo,
  className,
  assistente,
}: PainelModoAulaProps) {
  const desktop = useRecursosDesktop();
  const idTitulo = useId();
  if (!desktop || !aberto) return null;

  const info = SITUACOES[situacao];
  const Icone = info.icone;
  const ouvindo = microfoneLigado || situacao === "ouvindo";
  const trecho = trechoAtual.trim();

  return (
    <aside
      aria-labelledby={idTitulo}
      className={cn(
        "overflow-hidden rounded-2xl border border-border bg-card text-card-foreground",
        horizontal
          ? "grid w-full min-w-0 grid-cols-[300px_minmax(0,1fr)]"
          : "sticky top-4 flex max-h-[calc(100dvh-2rem)] w-[360px] shrink-0 flex-col",
        className,
      )}
    >
      <header className="col-span-2 flex items-start justify-between gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <p className={CLASSE_ROTULO}>Modo aula</p>
          <h2
            id={idTitulo}
            className="mt-0.5 line-clamp-2 break-words font-display text-base font-semibold leading-snug text-foreground"
            title={tituloDaAula}
          >
            {tituloDaAula}
          </h2>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onFechar}
          aria-label="Fechar o Modo aula"
          title="Fechar"
          className="h-8 w-8 shrink-0 rounded-lg text-foreground/60 hover:bg-surface-2 hover:text-foreground"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </header>

      <div className={cn("space-y-3 border-border px-4 py-4", horizontal ? "border-r" : "border-b")}>
        <div
          role={info.tom === "erro" ? "alert" : "status"}
          aria-live={info.tom === "erro" ? "assertive" : "polite"}
          className={cn(
            "flex items-start gap-3 rounded-xl border p-3",
            info.tom === "neutro" && "border-border bg-background/50",
            info.tom === "ativo" && "border-primary/40 bg-primary/10",
            info.tom === "atencao" && "border-warning/40 bg-warning/10",
            info.tom === "erro" && "border-destructive/40 bg-destructive/10",
          )}
        >
          <span
            className={cn(
              "relative grid h-10 w-10 shrink-0 place-items-center rounded-xl",
              info.tom === "neutro" && "bg-foreground/10 text-foreground/70",
              info.tom === "ativo" && "bg-primary text-primary-foreground",
              info.tom === "atencao" && "bg-warning/20 text-foreground",
              info.tom === "erro" && "bg-destructive/20 text-destructive",
            )}
          >
            {ouvindo && (
              <span
                className="absolute inset-0 animate-ping rounded-xl bg-primary/40 motion-reduce:animate-none"
                aria-hidden="true"
              />
            )}
            <Icone className="relative h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-display text-base font-semibold leading-tight text-foreground">
              {info.titulo}
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-foreground/65">{info.detalhe}</p>
            {situacao === "erro_ao_salvar" && onTentarSalvarDeNovo && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onTentarSalvarDeNovo}
                className={cn(CLASSE_BOTAO_CONTORNO, "mt-2")}
              >
                <RotateCw aria-hidden="true" />
                Tentar salvar de novo
              </Button>
            )}
          </div>
        </div>

        {ouvindo ? (
          <Button
            type="button"
            variant="outline"
            onClick={onParar}
            className="h-14 w-full rounded-xl border-primary/50 bg-background text-base font-semibold text-foreground shadow-none hover:bg-primary/10 hover:text-foreground"
          >
            <Square className="!h-4 !w-4 fill-current" aria-hidden="true" />
            Parar
          </Button>
        ) : (
          <Button
            type="button"
            onClick={onComecar}
            disabled={!info.podeComecar}
            className="h-14 w-full rounded-xl text-base font-semibold shadow-none"
          >
            <Mic className="!h-5 !w-5" aria-hidden="true" />
            Começar a ouvir
          </Button>
        )}

        {assistente &&
          (assistente.disponivel ? (
            <div className="space-y-1.5">
              <Button
                type="button"
                variant="outline"
                aria-pressed={assistente.ligado}
                onClick={assistente.onAlternar}
                disabled={!assistente.ligado && !ouvindo && !info.podeComecar}
                className={cn(CLASSE_BOTAO_CONTORNO, "w-full", assistente.ligado && "border-primary/50 bg-primary/10 text-primary")}
              >
                <Sparkles aria-hidden="true" />
                {assistente.ligado ? "Voltar a só anotar" : "Falar com o assistente"}
              </Button>
              {assistente.situacao && (
                <p role="status" className="text-xs leading-relaxed text-foreground/65">
                  {assistente.situacao}
                </p>
              )}
            </div>
          ) : (
            <p className="text-[11px] leading-relaxed text-foreground/55">
              Para falar com o assistente aqui, ligue o “Assistente de voz estendido” em Configurações.
            </p>
          ))}

        {ouvindo && (
          <div className="rounded-xl border border-dashed border-primary/40 bg-primary/5 px-3 py-2.5">
            <p className={CLASSE_ROTULO}>Reconhecendo agora</p>
            <p
              className={cn(
                "mt-1 max-h-24 overflow-y-auto whitespace-pre-wrap break-words text-sm leading-relaxed",
                trecho ? "italic text-foreground/85" : "text-foreground/45",
              )}
            >
              {trecho || "Aguardando você falar…"}
            </p>
          </div>
        )}
      </div>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {aviso && <div className="px-4 pt-3">{aviso}</div>}
        {assistente?.cartao && <div className="max-h-[45dvh] shrink-0 overflow-y-auto px-4 pt-3">{assistente.cartao}</div>}
        <div className="flex items-center justify-between px-4 pb-2 pt-3">
          <h3 className={CLASSE_ROTULO}>Anotações desta aula</h3>
          {anotacoes.length > 0 && (
            <span className="rounded-full bg-foreground/10 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-foreground/60">
              {anotacoes.length}
            </span>
          )}
        </div>
        <div className={cn("min-h-0 flex-1 overflow-y-auto px-4 pb-4", horizontal && "max-h-72")}>
          {anotacoes.length === 0 ? (
            <div className="flex flex-col items-center rounded-xl border border-dashed border-border bg-background/35 px-5 py-8 text-center">
              <span className="grid h-10 w-10 place-items-center rounded-2xl bg-primary/10 text-primary">
                <Mic className="h-5 w-5" aria-hidden="true" />
              </span>
              <p className="mt-3 text-sm font-semibold text-foreground">Nenhuma anotação ainda</p>
              <p className="mt-1 text-sm leading-relaxed text-foreground/55">
                Fale quando quiser. Diga 'vírgula' e 'ponto final' para pontuar.
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {anotacoes.map((anotacao) => (
                <ItemDaAnotacao
                  key={anotacao.id}
                  anotacao={anotacao}
                  onEditar={onEditarAnotacao}
                  onExcluir={onExcluirAnotacao}
                />
              ))}
            </ul>
          )}
        </div>
      </div>

      <footer className="col-span-2 flex items-start gap-2 border-t border-border bg-background/40 px-4 py-3">
        <Headphones className="mt-0.5 h-3.5 w-3.5 shrink-0 text-foreground/50" aria-hidden="true" />
        <p className="text-[11px] leading-relaxed text-foreground/60">
          Espaço pausa a aula e liga o microfone; aperte de novo para voltar. Use fone de ouvido. O navegador pode enviar o áudio a um servidor do fabricante.
        </p>
      </footer>
    </aside>
  );
}
