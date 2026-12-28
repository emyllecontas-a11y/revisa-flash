// "O que fazer hoje": revisões atrasadas, revisões do dia, aulas de hoje e conteúdos atrasados.
import { useRecursosDesktop } from "@/hooks/useRecursosDesktop";
import { useTarefasDeHoje } from "@/components/cerebro/useTarefasDeHoje";
import { TarefasDeHoje } from "@/components/cerebro/TarefasDeHoje";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { desfazer, listarRegistros } from "@/services/desfazerService";
import { cotaAtrasadas, lerLimite, salvarLimite } from "@/utils/limiteRevisoes";
import { useWeekSchedule } from "@/hooks/useWeekSchedule";
import { studyPlanService } from "@/services/studyPlanService";
import { useToast } from "@/hooks/useToast";
import { useDataEstudo } from "@/components/study-plan/useDataEstudo";
import { mensagemConteudo } from "@/utils/avisoConteudo";
import { localDateStr } from "@/utils/date";
import { aulasDoDia, revisoesConcluidasNoDia } from "@/services/resumoDoDiaService";
import type { StudyPlanEvent } from "@/types/study-plan";
import { BotaoReagendar, PainelReagendar } from "@/components/ReagendarConteudo";

interface Props<T> {
  userId: string | null;
  atrasadas: T[];
  deHoje: T[];
  renderRevisao: (rev: T, atrasada: boolean) => ReactNode;
  onMudou: () => Promise<unknown>;
  onGerenciar: () => void;
}

const segundaDe = (d: Date) =>
  localDateStr(new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)));
const titulo = "mb-2 mt-4 text-xs font-semibold text-foreground/60";

export function OQueFazerHoje<T>({ userId, atrasadas, deHoje, renderRevisao, onMudou, onGerenciar }: Props<T>) {
  const toast = useToast();
  const hojeStr = localDateStr();
  const { weekSchedule, atrasadas: conteudos, datasPara } = useWeekSchedule(userId, segundaDe(new Date()));
  const { perguntar, dialogo } = useDataEstudo();
  const [salvando, setSalvando] = useState(false);
  // Reagendar (só no computador): nada é salvo antes de "Confirmar"
  const [reagendando, setReagendando] = useState<string | null>(null);
  const [limite, setLimite] = useState(lerLimite);
  // "?foco=atrasados": rola até os atrasados quando eles carregam
  const [params] = useSearchParams();
  const atrasadosRef = useRef<HTMLDivElement>(null);
  const focou = useRef<URLSearchParams | null>(null);
  useEffect(() => {
    if (params.get("foco") !== "atrasados" || focou.current === params) return;
    const alvo = atrasadosRef.current?.querySelector("[data-atrasados]");
    if (!alvo) return;
    focou.current = params;
    alvo.scrollIntoView({ behavior: "smooth", block: "center" });
  });

  const aulas = aulasDoDia(weekSchedule, hojeStr);
  const concluidasHoje = revisoesConcluidasNoDia(listarRegistros(), hojeStr);
  const cota = cotaAtrasadas(limite, deHoje.length, concluidasHoje.length, atrasadas.length);

  const executar = async (acao: () => Promise<string>) => {
    setSalvando(true);
    try {
      toast.success(await acao());
      await onMudou();
    } catch (e) {
      console.error("[OQueFazerHoje]", e);
      toast.error("Não foi possível salvar. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  };

  const passar = (event: StudyPlanEvent) =>
    executar(async () => {
      await studyPlanService.passarParaHoje(userId!, event);
      return "Atividade passada para hoje";
    });

  const alternar = async (event: StudyPlanEvent) => {
    const novo = event.status === "done" ? "pending" : "done";
    const data = novo === "done" ? await perguntar(event) : undefined;
    if (data === null) return;
    await executar(async () => {
      let aviso: string | null = null;
      await studyPlanService.setOccurrenceStatus(userId!, event, novo, (r) => { aviso = mensagemConteudo(r); }, data);
      return aviso ?? (novo === "done" ? "Marcada como feita" : "Marcada como pendente");
    });
  };

  const voltar = (chave: string) =>
    executar(async () => {
      const r = await desfazer(chave);
      return r === "ok" ? "Conclusão desfeita" : "Não dá para desfazer: houve mudanças depois.";
    });

  const botao = "rounded-full border border-border px-3 py-1 text-xs font-medium disabled:opacity-50";

  const desktop = useRecursosDesktop();
  const navigate = useNavigate();
  const tarefas = useTarefasDeHoje(userId, desktop);

  if (!userId) return null;

  return (
    <div className="rf-card p-5" ref={atrasadosRef}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-sm font-bold">O que fazer hoje</h3>
        <button type="button" className={botao} onClick={onGerenciar}>Plano</button>
      </div>
      <label className="mt-2 flex items-center gap-2 text-[11px] text-foreground/50">
        Revisões por dia
        <select
          value={limite}
          onChange={(e) => { const n = Number(e.target.value); setLimite(n); salvarLimite(n); }}
          className="rounded-md border border-border bg-background px-2 py-1"
        >
          {[3, 5, 8, 10, 15, 0].map((n) => <option key={n} value={n}>{n || "sem limite"}</option>)}
        </select>
      </label>

      {atrasadas.length > 0 && (
        <>
          <p data-atrasados className={titulo}>Revisões atrasadas ({atrasadas.length})</p>
          <ul className="space-y-2">{atrasadas.slice(0, cota).map((r) => renderRevisao(r, true))}</ul>
          {atrasadas.length > cota && (
            <p className="mt-2 text-[11px] text-foreground/45">
              {atrasadas.length - cota} ficam para os próximos dias.
            </p>
          )}
        </>
      )}
      {deHoje.length > 0 && (
        <>
          <p className={titulo}>Revisões de hoje</p>
          <ul className="space-y-2">{deHoje.map((r) => renderRevisao(r, false))}</ul>
        </>
      )}
      {aulas.length > 0 && (
        <>
          <p className={titulo}>Aulas de hoje</p>
          <ul className="space-y-2">
            {aulas.map((e) => (
              <li key={`${e.sourceType}-${e.sourceId}`} className="flex items-center justify-between gap-2 rounded-xl bg-background/40 p-3">
                <span className="min-w-0">
                  <span className={`block truncate text-sm font-medium ${e.status === "done" ? "line-through opacity-60" : ""}`}>{e.taskName}</span>
                  <span className="block truncate text-[11px] text-foreground/50">{e.lessonTopic || e.theme}</span>
                </span>
                <button type="button" className={botao} disabled={salvando} onClick={() => alternar(e)}>
                  {e.status === "done" ? "Desmarcar" : "Feita"}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <TarefasDeHoje
        tarefas={tarefas.lista}
        carregando={false}
        onFeita={tarefas.concluir}
        onAbrir={(id) => navigate(`/cerebro?dia=${tarefas.lista.find((t) => t.id === id)?.dia}`)}
      />

      {conteudos.length > 0 && (
        <>
          <p data-atrasados className={titulo}>Conteúdos atrasados ({conteudos.length})</p>
          <ul className="max-h-80 space-y-2 overflow-y-auto">
            {conteudos.map((e) => {
              const chave = `${e.sourceType}-${e.sourceId}-${e.date}`;
              const painelId = `reagendar-${chave}`;
              return (
              <li key={chave} className="rounded-xl bg-background/40 p-3">
                <p className="truncate text-sm font-medium">{e.taskName}</p>
                <p className="truncate text-[11px] text-foreground/50">
                  {(e.originalDate ?? e.date).split("-").reverse().join("/")}
                  {e.lessonTopic || e.theme ? `, ${e.lessonTopic || e.theme}` : ""}
                </p>
                <div className="mt-2 flex gap-2">
                  <button type="button" disabled={salvando} onClick={() => passar(e)} className={botao}>Passar para hoje</button>
                  <button type="button" disabled={salvando} onClick={() => alternar(e)} className={botao}>Já estudei</button>
                  {desktop && (
                    <BotaoReagendar
                      aberto={reagendando === chave}
                      painelId={painelId}
                      disabled={salvando}
                      onClick={() => setReagendando(reagendando === chave ? null : chave)}
                    />
                  )}
                </div>
                {desktop && reagendando === chave && (
                  <PainelReagendar
                    id={painelId}
                    datas={datasPara(e)}
                    salvando={salvando}
                    onConfirmar={async ({ data, horario, fim }) => {
                      await executar(async () => {
                        await studyPlanService.moverParaData(userId!, e, data, { startTime: horario, endTime: fim });
                        return `Atividade reagendada para ${data.split("-").reverse().join("/")} às ${horario}`;
                      });
                      setReagendando(null);
                    }}
                    onCancelar={() => setReagendando(null)}
                  />
                )}
              </li>
              );
            })}
          </ul>
        </>
      )}
      {concluidasHoje.length > 0 && (
        <>
          <p className={titulo}>Revisões concluídas hoje</p>
          <ul className="space-y-2">
            {concluidasHoje.map((r) => (
              <li key={r.chave} className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate opacity-60">{r.titulo}</span>
                <button type="button" className={botao} disabled={salvando} onClick={() => voltar(r.chave)}>Desfazer</button>
              </li>
            ))}
          </ul>
        </>
      )}
      {!atrasadas.length && !deHoje.length && !aulas.length && !conteudos.length && !tarefas.lista.length && (
        <p className="py-4 text-center text-sm text-foreground/45">Nada pendente para hoje.</p>
      )}
      {dialogo}
    </div>
  );
}
