import { HardDrive, LogOut } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface DialogoSairProps {
  aberto: boolean;
  quantidade: number;
  onCancelar: () => void;
  onSair: () => void;
}

export function DialogoSair({ aberto, quantidade, onCancelar, onSair }: DialogoSairProps) {
  return (
    <Dialog
      open={aberto}
      onOpenChange={(proximoAberto) => {
        if (!proximoAberto) onCancelar();
      }}
    >
      <DialogContent className="border-border bg-popover text-popover-foreground sm:max-w-md">
        <DialogHeader>
          <span className="mb-2 grid h-11 w-11 place-items-center rounded-xl bg-warning/10 text-warning">
            <HardDrive className="h-5 w-5" aria-hidden="true" />
          </span>
          <DialogTitle className="font-display text-xl">Sair da conta?</DialogTitle>
          <DialogDescription className="pt-1 leading-relaxed text-foreground/65">
            Há {quantidade} anotações ainda não enviadas. Elas permanecerão salvas neste
            computador.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="mt-3 flex-col-reverse gap-2 sm:flex-row sm:space-x-0">
          <Button
            type="button"
            variant="outline"
            onClick={onCancelar}
            autoFocus
            className="rounded-xl border-border bg-background shadow-none hover:bg-surface-2 hover:text-foreground"
          >
            Cancelar
          </Button>
          <Button type="button" onClick={onSair} className="rounded-xl font-semibold">
            <LogOut aria-hidden="true" />
            Sair e manter neste computador
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
