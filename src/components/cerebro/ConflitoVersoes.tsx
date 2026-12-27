import { Check, Cloud, Copy, GitCompareArrows, HardDrive } from "lucide-react";

import { Button } from "@/components/ui/button";

export interface ConflitoVersoesProps {
  textoLocal: string;
  textoRemoto: string;
  onManterLocal: () => void;
  onManterRemota: () => void;
  onManterDuas: () => void;
}

export function ConflitoVersoes({
  textoLocal,
  textoRemoto,
  onManterLocal,
  onManterRemota,
  onManterDuas,
}: ConflitoVersoesProps) {
  return (
    <section
      className="rf-card border-warning/35 p-5"
      aria-labelledby="conflito-versoes-titulo"
    >
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-warning/10 text-warning">
          <GitCompareArrows className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <h2 id="conflito-versoes-titulo" className="font-display text-lg font-semibold">
            Duas versões
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-foreground/60">
            Esta anotação foi alterada em dois lugares. Escolha qual texto manter.
          </p>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-4">
        <article className="flex min-w-0 flex-col rounded-xl border border-border bg-background/60 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-primary">
            <HardDrive className="h-4 w-4" aria-hidden="true" />
            Neste computador
          </div>
          <p className="mt-3 flex-1 whitespace-pre-wrap text-sm leading-6 text-foreground/80">
            {textoLocal}
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={onManterLocal}
            className="mt-4 w-full rounded-xl border-primary/35 bg-primary/5 text-primary shadow-none hover:bg-primary/15 hover:text-primary"
          >
            <Check aria-hidden="true" />
            Manter esta
          </Button>
        </article>

        <article className="flex min-w-0 flex-col rounded-xl border border-border bg-background/60 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground/65">
            <Cloud className="h-4 w-4" aria-hidden="true" />
            Versão enviada
          </div>
          <p className="mt-3 flex-1 whitespace-pre-wrap text-sm leading-6 text-foreground/80">
            {textoRemoto}
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={onManterRemota}
            className="mt-4 w-full rounded-xl border-border bg-surface shadow-none hover:bg-surface-2 hover:text-foreground"
          >
            <Check aria-hidden="true" />
            Manter esta
          </Button>
        </article>
      </div>

      <div className="mt-4 flex justify-end border-t border-border/70 pt-4">
        <Button type="button" onClick={onManterDuas} className="rounded-xl font-semibold">
          <Copy aria-hidden="true" />
          Manter as duas
        </Button>
      </div>
    </section>
  );
}
