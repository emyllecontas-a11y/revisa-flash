// Atividades do plano que não foram feitas (últimos 30 dias).
import { useState } from "react";
import { useWeekSchedule } from "@/hooks/useWeekSchedule";
import { studyPlanService } from "@/services/studyPlanService";
import { useToast } from "@/hooks/useToast";
import { useDataEstudo } from "@/components/study-plan/useDataEstudo";
import { mensagemConteudo } from "@/utils/avisoConteudo";
import { localDateStr } from "@/utils/date";
import type { StudyPlanEvent } from "@/types/study-plan";

export function ConteudosAtrasados({ userId }: { userId: string | null }) {
  const toast = useToast();
  const { atrasadas } = useWeekSchedule(userId, localDateStr());
  const { perguntar, dialogo } = useDataEstudo();
  const [salvando, setSalvando] = useState(false);

  const executar = async (acao: () => Promise<string>, erro: string) => {
    setSalvando(true);
    try {
      toast.success(await acao());
    } catch (e) {
      console.error("[ConteudosAtrasados]", e);
      toast.error(erro);
    } finally {
      setSalvando(false);
    }
  };

  const passar = (event: StudyPlanEvent) =>
    executar(async () => {
      await studyPlanService.passarParaHoje(userId!, event);
      return "Atividade passada para hoje";
    }, "Não foi possível passar para hoje.");

  const feita = async (event: StudyPlanEvent) => {
    const data = await perguntar(event);
    if (data === null) return;
    await executar(async () => {
      let aviso: string | null = null;
      await studyPlanService.setOccurrenceStatus(userId!, event, "done", (r) => { aviso = mensagemConteudo(r); }, data);
      return aviso ?? "Marcada como feita";
    }, "Não foi possível marcar como feita.");
  };

  if (!userId || atrasadas.length === 0) return null;

  return (
    <div className="rf-card p-5">
      <h3 className="mb-3 font-display text-sm font-bold">Conteúdos atrasados ({atrasadas.length})</h3>
      <ul className="max-h-80 space-y-2 overflow-y-auto">
        {atrasadas.map((e) => (
          <li key={`${e.sourceType}-${e.sourceId}-${e.date}`} className="rounded-xl bg-background/40 p-3">
            <p className="truncate text-sm font-medium">{e.taskName}</p>
            <p className="truncate text-[11px] text-foreground/50">
              {(e.originalDate ?? e.date).split("-").reverse().join("/")}
              {e.lessonTopic || e.theme ? `, ${e.lessonTopic || e.theme}` : ""}
            </p>
            <div className="mt-2 flex gap-2">
              <button type="button" disabled={salvando} onClick={() => passar(e)}
                className="rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground disabled:opacity-50">
                Passar para hoje
              </button>
              <button type="button" disabled={salvando} onClick={() => feita(e)}
                className="rounded-full border border-border px-3 py-1 text-xs font-medium disabled:opacity-50">
                Já estudei
              </button>
            </div>
          </li>
        ))}
      </ul>
      {dialogo}
    </div>
  );
}
