import type { ReactNode } from "react";
import {
  CheckCircle2,
  CircleAlert,
  LoaderCircle,
  Pencil,
  RotateCcw,
  RotateCw,
  Sparkles,
  Undo2,
  Quote,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export type EstadoCartaoAnotacao = "salva" | "editando" | "desfeita" | "erro";

export type EstadoPontuacaoAnotacao = "pontuando" | "pontuada" | "como-falada" | "nenhum";

export interface CartaoAnotacaoSalvaProps {
  /** Texto da anotação. Quebras de linha são preservadas. */
  texto: string;
  /** Estado geral do cartão. Padrão: "salva". */
  estado?: EstadoCartaoAnotacao;
  /** Estado da pontuação automática. Padrão: "nenhum" (não mostra nada). */
  pontuacao?: EstadoPontuacaoAnotacao;
  /** Etiquetas de assunto. */
  vinculos?: ReactNode;
  /** Botões Dúvida, Errei, Importante e Tarefa. */
  marcadores?: ReactNode;
  onEditar?: () => void;
  onDesfazer?: () => void;
  /** Modo edição: valor atual do campo. */
  valorEdicao?: string;
  onMudarEdicao?: (valor: string) => void;
  onSalvar?: () => void;
  onCancelar?: () => void;
  /** Desabilita os botões do modo edição enquanto salva. */
  salvando?: boolean;
  /** Estado de erro: detalhe opcional abaixo do título. */
  mensagemErro?: string;
  onTentarDeNovo?: () => void;
  /** Mostra o carregamento no botão "Tentar de novo". */
  tentando?: boolean;
  className?: string;
}

const CLASSE_BOTAO_SUAVE =
  "h-7 rounded-full px-3 text-xs text-foreground/60 hover:bg-surface-2 hover:text-foreground";

function TextoDaAnotacao({ texto, className }: { texto: string; className?: string }) {
  return (
    <p
      className={cn(
        "whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground/85 [overflow-wrap:anywhere]",
        className,
      )}
    >
      {texto}
    </p>
  );
}

function IndicadorPontuacao({ pontuacao }: { pontuacao: EstadoPontuacaoAnotacao }) {
  if (pontuacao === "nenhum") return null;

  if (pontuacao === "pontuando") {
    return (
      <p className="flex items-center gap-1.5 text-[11px] text-foreground/50" role="status">
        <LoaderCircle className="h-3 w-3 shrink-0 animate-spin text-primary" aria-hidden="true" />
        Pontuando...
      </p>
    );
  }

  if (pontuacao === "pontuada") {
    return (
      <p className="flex items-center gap-1.5 text-[11px] text-foreground/50" role="status">
        <Sparkles className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
        Pontuada
      </p>
    );
  }

  return (
    <p className="flex items-center gap-1.5 text-[11px] text-foreground/50" role="status">
      <Quote className="h-3 w-3 shrink-0 text-foreground/40" aria-hidden="true" />
      Ficou como foi falado
    </p>
  );
}

export function CartaoAnotacaoSalva({
  texto,
  estado = "salva",
  pontuacao = "nenhum",
  vinculos,
  marcadores,
  onEditar,
  onDesfazer,
  valorEdicao,
  onMudarEdicao,
  onSalvar,
  onCancelar,
  salvando = false,
  mensagemErro,
  onTentarDeNovo,
  tentando = false,
  className,
}: CartaoAnotacaoSalvaProps) {
  if (estado === "desfeita") {
    return (
      <div
        className={cn(
          "flex items-center gap-2.5 rounded-xl border border-dashed border-border bg-surface px-3.5 py-3",
          className,
        )}
        role="status"
      >
        <Undo2 className="h-4 w-4 shrink-0 text-foreground/45" aria-hidden="true" />
        <p className="text-sm text-foreground/60">Anotação desfeita</p>
      </div>
    );
  }

  if (estado === "erro") {
    return (
      <div
        className={cn("rounded-xl border border-destructive/40 bg-destructive/10 p-4", className)}
        role="alert"
      >
        <div className="flex items-start gap-3">
          <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-destructive">Não foi possível salvar</p>
            {mensagemErro && (
              <p className="mt-1 text-xs leading-relaxed text-foreground/70">{mensagemErro}</p>
            )}
          </div>
        </div>
        <div className="mt-3 rounded-lg border border-border bg-background/60 px-3 py-2.5">
          <TextoDaAnotacao texto={texto} />
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onTentarDeNovo}
          disabled={tentando}
          className="mt-3 h-8 rounded-full border-destructive/40 bg-transparent px-3 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
        >
          {tentando ? (
            <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          Tentar de novo
        </Button>
      </div>
    );
  }

  const editando = estado === "editando";
  const valorDoCampo = valorEdicao ?? texto;

  return (
    <div className={cn("rounded-xl border border-success/30 bg-success/10 p-4", className)}>
      <div className="flex items-center gap-2">
        <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
        <p className="text-sm font-semibold">Anotação salva</p>
      </div>

      {editando ? (
        <form
          className="mt-3"
          onSubmit={(evento) => {
            evento.preventDefault();
            onSalvar?.();
          }}
        >
          <Textarea
            value={valorDoCampo}
            onChange={(evento) => onMudarEdicao?.(evento.target.value)}
            aria-label="Texto da anotação"
            rows={4}
            disabled={salvando}
            className="max-h-60 min-h-[96px] resize-y rounded-xl bg-background px-3.5 py-2.5 text-sm leading-relaxed"
          />
          <div className="mt-3 flex items-center gap-2">
            <Button
              type="submit"
              size="sm"
              disabled={salvando || !valorDoCampo.trim()}
              className="h-8 rounded-full px-4 text-xs"
            >
              {salvando && <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              Salvar
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onCancelar}
              disabled={salvando}
              className={cn(CLASSE_BOTAO_SUAVE, "h-8")}
            >
              Cancelar
            </Button>
          </div>
        </form>
      ) : (
        <>
          <TextoDaAnotacao texto={texto} className="mt-2.5" />

          {pontuacao !== "nenhum" && (
            <div className="mt-2">
              <IndicadorPontuacao pontuacao={pontuacao} />
            </div>
          )}

          {vinculos && <div className="mt-3 min-w-0">{vinculos}</div>}

          {marcadores && (
            <div className="mt-3 min-w-0">{marcadores}</div>
          )}

          <div className="mt-3 flex items-center gap-1 border-t border-success/20 pt-2.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onEditar}
              className={CLASSE_BOTAO_SUAVE}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              Editar
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onDesfazer}
              className={CLASSE_BOTAO_SUAVE}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Desfazer
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
