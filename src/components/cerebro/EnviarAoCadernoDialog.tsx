import { useId, type FormEvent } from "react";
import { LoaderCircle, NotebookPen } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export type TipoErro = "conceito" | "interpretacao" | "memoria" | "atencao";

export interface EnvioAoCaderno {
  pergunta: string;
  respostaCorreta: string;
  tipo: TipoErro;
}

export interface EnviarAoCadernoDialogProps {
  aberto: boolean;
  perguntaInicial: string;
  disciplina?: string;
  topico?: string;
  salvando: boolean;
  erro?: string;
  onCancelar: () => void;
  onEnviar: (dados: EnvioAoCaderno) => void;
}

const TIPOS: { valor: TipoErro; rotulo: string }[] = [
  { valor: "conceito", rotulo: "Conceito" },
  { valor: "interpretacao", rotulo: "Interpretação" },
  { valor: "memoria", rotulo: "Memória" },
  { valor: "atencao", rotulo: "Atenção" },
];

export function EnviarAoCadernoDialog({
  aberto, perguntaInicial, disciplina, topico, salvando, erro, onCancelar, onEnviar,
}: EnviarAoCadernoDialogProps) {
  const id = useId();
  // Desmontar os campos ao fechar descarta somente o rascunho visual do formulário.
  if (!aberto) return null;

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (salvando) return;
    const formulario = evento.currentTarget;
    const resposta = formulario.elements.namedItem("respostaCorreta") as HTMLTextAreaElement;
    resposta.setCustomValidity(resposta.value.trim() ? "" : "Preencha a resposta correta.");
    if (!formulario.reportValidity()) return;
    const dados = new FormData(formulario);
    onEnviar({
      pergunta: String(dados.get("pergunta") ?? ""),
      respostaCorreta: resposta.value,
      tipo: String(dados.get("tipo") ?? "conceito") as TipoErro,
    });
  }

  return (
    <Dialog open={aberto} onOpenChange={(valor) => { if (!valor && !salvando) onCancelar(); }}>
      <DialogContent
        className="max-h-[85vh] overflow-y-auto rounded-2xl border-border bg-background [&>button]:hidden"
        onEscapeKeyDown={(evento) => { if (salvando) evento.preventDefault(); }}
        onInteractOutside={(evento) => { if (salvando) evento.preventDefault(); }}>
        <DialogHeader>
          <span className="mb-2 grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary">
            <NotebookPen className="h-5 w-5" aria-hidden="true" />
          </span>
          <DialogTitle className="font-display text-xl">Enviar ao Caderno de Erros</DialogTitle>
          <DialogDescription className="text-sm leading-relaxed text-foreground/60">
            Revise a pergunta e registre a resposta correta para consultar depois.
          </DialogDescription>
        </DialogHeader>

        {(disciplina || topico) && (
          <dl className="flex flex-wrap gap-x-5 gap-y-2 rounded-xl border border-border bg-surface/60 px-4 py-3">
            {disciplina && <div className="min-w-0"><dt className="text-[10px] font-semibold uppercase tracking-wider text-foreground/45">Disciplina</dt><dd className="mt-1 break-words text-xs text-foreground/80">{disciplina}</dd></div>}
            {topico && <div className="min-w-0"><dt className="text-[10px] font-semibold uppercase tracking-wider text-foreground/45">Tópico</dt><dd className="mt-1 break-words text-xs text-foreground/80">{topico}</dd></div>}
          </dl>
        )}

        <form onSubmit={enviar} className="space-y-4" aria-busy={salvando}>
          <div className="space-y-2">
            <Label htmlFor={`${id}-pergunta`}>Pergunta</Label>
            <Textarea id={`${id}-pergunta`} name="pergunta" defaultValue={perguntaInicial} disabled={salvando}
              rows={3} className="rounded-xl border-border bg-surface/40 shadow-none" />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-resposta`}>Resposta correta <span className="text-destructive">*</span></Label>
            <Textarea id={`${id}-resposta`} name="respostaCorreta" required disabled={salvando} rows={4}
              placeholder="Escreva a resposta correta"
              onChange={(evento) => evento.currentTarget.setCustomValidity("")}
              className="rounded-xl border-border bg-surface/40 shadow-none" />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-tipo`}>Tipo</Label>
            <Select name="tipo" defaultValue="conceito" disabled={salvando}>
              <SelectTrigger id={`${id}-tipo`} className="rounded-xl border-border bg-surface/40 shadow-none">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>{TIPOS.map(({ valor, rotulo }) => <SelectItem key={valor} value={valor}>{rotulo}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          {erro && <p className="rounded-xl border border-destructive/35 bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{erro}</p>}
          <DialogFooter className="gap-2 pt-2">
            <Button type="button" variant="outline" disabled={salvando} onClick={onCancelar}
              className="rounded-xl border-border bg-background shadow-none hover:bg-surface-2 hover:text-foreground">Cancelar</Button>
            <Button type="submit" disabled={salvando} aria-label={salvando ? "Enviando..." : "Enviar ao Caderno"} className="rounded-xl shadow-none">
              {salvando ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <NotebookPen aria-hidden="true" />}
              <span role="status" aria-live="polite">{salvando ? "Enviando..." : "Enviar ao Caderno"}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
