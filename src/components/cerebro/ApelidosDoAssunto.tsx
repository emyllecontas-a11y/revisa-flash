import { useId, type FormEvent } from "react";
import { CircleAlert, LoaderCircle, Plus, Tags, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface ApelidosDoAssuntoProps {
  /** Apelidos já salvos, na ordem em que devem aparecer. */
  apelidos: string[];
  /** Valor atual do campo de novo apelido. */
  valor: string;
  onMudarValor: (valor: string) => void;
  onAdicionar: () => void;
  onRemover: (apelido: string) => void;
  /** Mostra o carregamento e trava o campo e os botões. */
  salvando?: boolean;
  /** Mensagem de erro, por exemplo "Este apelido já existe". */
  erro?: string | null;
  className?: string;
}

export function ApelidosDoAssunto({
  apelidos,
  valor,
  onMudarValor,
  onAdicionar,
  onRemover,
  salvando = false,
  erro = null,
  className,
}: ApelidosDoAssuntoProps) {
  const tituloId = useId();
  const campoId = useId();
  const erroId = useId();
  const campoVazio = valor.trim().length === 0;

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (campoVazio || salvando) return;
    onAdicionar();
  }

  return (
    <section
      className={cn("rf-card p-5", className)}
      aria-labelledby={tituloId}
      aria-busy={salvando}
    >
      <h2
        id={tituloId}
        className="flex items-center gap-2 font-display text-base font-semibold text-foreground"
      >
        <Tags className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        Apelidos
      </h2>
      <p className="mt-1 text-xs leading-relaxed text-foreground/60">
        Outras formas de escrever o nome deste assunto, para o app reconhecer quando você anotar.
      </p>

      {apelidos.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-border bg-background/35 px-3.5 py-3 text-xs leading-relaxed text-foreground/55">
          Nenhum apelido ainda. Adicione abreviações ou outros nomes que você costuma usar.
        </p>
      ) : (
        <ul className="mt-4 flex flex-wrap gap-2" aria-label="Apelidos salvos">
          {apelidos.map((apelido) => (
            <li
              key={apelido}
              className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-xl border border-border bg-surface-2/60 py-1 pl-3 pr-1 text-xs text-foreground/80"
            >
              <span className="min-w-0 break-words [overflow-wrap:anywhere]">{apelido}</span>
              <button
                type="button"
                onClick={() => onRemover(apelido)}
                disabled={salvando}
                aria-label={`Remover apelido: ${apelido}`}
                title="Remover apelido"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-foreground/45 transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={enviar} className="mt-4 flex items-start gap-2" noValidate>
        <div className="min-w-0 flex-1">
          <label htmlFor={campoId} className="sr-only">
            Novo apelido
          </label>
          <Input
            id={campoId}
            value={valor}
            onChange={(evento) => onMudarValor(evento.target.value)}
            placeholder="Ex.: Dir. Const."
            autoComplete="off"
            disabled={salvando}
            aria-invalid={erro ? true : undefined}
            aria-describedby={erro ? erroId : undefined}
            className={cn(
              "h-9 rounded-xl border-border bg-background px-3 text-sm shadow-none placeholder:text-foreground/35 focus-visible:ring-2",
              erro && "border-destructive/60 focus-visible:ring-destructive/40",
            )}
          />
        </div>
        <Button
          type="submit"
          size="sm"
          disabled={campoVazio || salvando}
          className="h-9 shrink-0 rounded-xl px-3 font-semibold shadow-none"
        >
          {salvando ? (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          ) : (
            <Plus aria-hidden="true" />
          )}
          {salvando ? "Salvando..." : "Adicionar"}
        </Button>
      </form>

      {erro && (
        <p
          id={erroId}
          className="mt-2 flex items-start gap-1.5 text-xs leading-relaxed text-destructive"
          role="alert"
        >
          <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {erro}
        </p>
      )}
    </section>
  );
}
