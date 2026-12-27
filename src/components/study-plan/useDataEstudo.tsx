// Pergunta "Quando você estudou?" ao marcar como feita uma atividade de um dia que já passou.
import { useState } from "react";
import {
  AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { localDateStr } from "@/utils/date";
import type { StudyPlanEvent } from "@/types/study-plan";

type Resposta = string | null | undefined;

export function useDataEstudo() {
  const [pedido, setPedido] = useState<{ planejada: string; responder: (r: Resposta) => void } | null>(null);
  const [outra, setOutra] = useState("");

  /** undefined = não precisa perguntar; null = a usuária cancelou; texto = data escolhida. */
  const perguntar = (event: StudyPlanEvent): Promise<Resposta> => {
    const afetaRevisao = event.activityType === "theory" || event.activityType === "questions";
    if (!afetaRevisao || event.date >= localDateStr()) return Promise.resolve(undefined);
    setOutra("");
    return new Promise((responder) => setPedido({ planejada: event.date, responder }));
  };

  const responder = (r: Resposta) => {
    pedido?.responder(r);
    setPedido(null);
  };

  const agora = new Date();
  const ontem = localDateStr(new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - 1));
  const br = (d: string) => d.split("-").reverse().join("/");
  const botao = "w-full rounded-full border border-border px-4 py-2.5 text-sm font-medium hover:bg-accent/40";

  const dialogo = (
    <AlertDialog open={pedido !== null} onOpenChange={(aberto) => { if (!aberto) responder(null); }}>
      <AlertDialogContent className="max-w-sm" onClick={(e) => e.stopPropagation()}>
        <AlertDialogHeader>
          <AlertDialogTitle>Quando você estudou?</AlertDialogTitle>
          <AlertDialogDescription>As revisões serão contadas a partir desse dia.</AlertDialogDescription>
        </AlertDialogHeader>
        <button type="button" className={botao} onClick={() => responder(localDateStr())}>Hoje</button>
        <button type="button" className={botao} onClick={() => responder(ontem)}>Ontem</button>
        {pedido && pedido.planejada !== ontem && (
          <button type="button" className={botao} onClick={() => responder(pedido.planejada)}>
            No dia planejado ({br(pedido.planejada)})
          </button>
        )}
        <div className="flex gap-2">
          <input
            type="date" value={outra} max={localDateStr()} onChange={(e) => setOutra(e.target.value)}
            aria-label="Outra data"
            className="min-w-0 flex-1 rounded-full border border-border bg-background px-4 py-2 text-sm"
          />
          <button type="button" disabled={!outra || outra > localDateStr()} onClick={() => responder(outra)}
            className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-40">
            Usar data
          </button>
        </div>
        <button type="button" className="text-xs text-foreground/50 hover:text-foreground" onClick={() => responder(null)}>
          Cancelar
        </button>
      </AlertDialogContent>
    </AlertDialog>
  );

  return { perguntar, dialogo };
}
