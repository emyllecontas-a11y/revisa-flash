// src/components/PlanoDiaCard.tsx
// "Plano de hoje": mostra as atividades e os assuntos/aulas do dia a partir da aba
// Calendário → Plano de Estudos (a mesma fonte da Rotina semanal).

import { ehLembrete, ehPausa } from "@/utils/pausa";
import { useDataEstudo } from "@/components/study-plan/useDataEstudo";
import { useState } from "react";
import { CheckCircle2, Circle, CalendarCheck, Settings } from "lucide-react";
import { useAppUser } from "@/contexts/UserContext";
import { useWeekSchedule } from "@/hooks/useWeekSchedule";
import { useToast } from "@/hooks/useToast";
import { studyPlanService, type OccurrenceStatus } from "@/services/studyPlanService";
import { mensagemConteudo } from "@/utils/avisoConteudo";
import { localDateStr, parseLocalDate } from "@/utils/date";
import type { StudyPlanEvent } from "@/utils/generateWeekSchedule";

/** Segunda-feira da semana da data (YYYY-MM-DD). */
function segundaDa(dataISO: string): string {
  const d = parseLocalDate(dataISO);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return localDateStr(d);
}

export function PlanoDiaCard({ data, titulo, onAbrirGerenciamento }: { data?: string; titulo?: string; onAbrirGerenciamento: () => void }) {
  const { user } = useAppUser();
  const userId = user?.id ?? (typeof localStorage !== "undefined" ? localStorage.getItem("revisaflash_user_id") : null);
  const toast = useToast();
  const [salvando, setSalvando] = useState<string | null>(null);
  const { perguntar, dialogo } = useDataEstudo();

  const dataISO = data ?? localDateStr();
  const ehHoje = dataISO === localDateStr();
  const { weekSchedule, isLoading } = useWeekSchedule(userId, segundaDa(dataISO));

  const dia = weekSchedule?.days.find((d) => d.date === dataISO);
  const eventos: StudyPlanEvent[] = dia ? [...dia.morning, ...dia.afternoon, ...dia.evening] : [];
  const estudos = eventos.filter((e) => !ehLembrete(e.activityType, e.taskName));
  // Revisão e questões gerais aparecem só como aviso (pausas continuam fora deste cartão)
  const lembretes = eventos.filter((e) => ehLembrete(e.activityType, e.taskName) && !ehPausa(e.activityType, e.taskName));
  const feitas = estudos.filter((e) => e.status === "done").length;

  const alternar = async (event: StudyPlanEvent) => {
    if (!userId || salvando) return;
    const novo: OccurrenceStatus = event.status === "done" ? "pending" : "done";
    const dataEstudo = novo === "done" ? await perguntar(event) : undefined;
    if (dataEstudo === null) return;
    setSalvando(event.id);
    try {
      let aviso: string | null = null;
      await studyPlanService.setOccurrenceStatus(userId, event, novo, (r) => { aviso = mensagemConteudo(r); }, dataEstudo);
      toast.success(novo === "done" ? "Marcada como feita" : "Marcada como pendente", { description: aviso ?? event.taskName });
    } catch (e) {
      console.error("[PlanoDiaCard] Erro ao marcar atividade:", e);
      toast.error("Não foi possível alterar a atividade.");
    } finally {
      setSalvando(null);
    }
  };

  return (
    <div className="rf-card p-5">
      {dialogo}
      <header className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 font-display text-sm font-bold">
            <CalendarCheck className="h-4 w-4 text-primary" /> {titulo ?? (ehHoje ? "Plano de hoje" : "Plano do dia")}
          </h3>
          {!ehHoje && <p className="mt-1 text-xs text-foreground/50">{dataISO.split("-").reverse().join("/")}</p>}
        </div>
        <div className="flex items-center gap-2">
          {estudos.length > 0 && <span className="text-xs font-medium tabular-nums text-foreground/50">{feitas}/{estudos.length}</span>}
          <button type="button" onClick={onAbrirGerenciamento} className="grid h-7 w-7 place-items-center rounded-md text-foreground/40 transition-colors hover:bg-white/5 hover:text-foreground" title="Gerenciar plano" aria-label="Gerenciar plano">
            <Settings className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {isLoading ? (
        <p className="py-4 text-center text-xs text-foreground/40">Carregando plano…</p>
      ) : estudos.length === 0 && lembretes.length === 0 ? (
        <div className="py-2 text-center">
          <p className="mb-3 text-sm text-foreground/55">Nada planejado para este dia.</p>
          <button type="button" onClick={onAbrirGerenciamento} className="rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90">Abrir plano de estudos</button>
        </div>
      ) : (
        <ul className="max-h-[420px] space-y-2 overflow-y-auto">
          {estudos.map((e) => {
            const feito = e.status === "done";
            const assunto = e.lessonTopic || e.theme || e.topicName || "";
            return (
              <li key={e.id}>
                <button type="button" onClick={() => alternar(e)} disabled={salvando === e.id} className="flex w-full items-start gap-3 rounded-xl border border-border/60 bg-background/40 p-3 text-left transition-colors hover:bg-background/60 disabled:opacity-50">
                  {feito ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-foreground/30" />}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-widest text-foreground/55">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: e.taskColor }} />
                      {e.startTime}–{e.endTime}
                    </div>
                    <div className={`text-sm font-medium ${feito ? "text-foreground/40 line-through" : ""}`}>{e.taskName}</div>
                    {assunto && <div className="text-xs text-foreground/70">{assunto}</div>}
                    {e.lessonDescription && <div className="text-[11px] text-foreground/50">{e.lessonDescription}</div>}
                  </div>
                </button>
              </li>
            );
          })}
          {lembretes.map((e) => (
            <li key={e.id} className="px-3 py-1 text-xs text-foreground/55">
              {e.startTime}–{e.endTime} · {e.taskName}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
