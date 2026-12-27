// src/routes/calendario.tsx
import { AppShell } from "@/components/app-shell";
import {
  ChevronLeft, ChevronRight, Plus, BookOpen, Trash2, X, Loader2
} from "lucide-react";
import { useState, useEffect, useCallback, useMemo } from "react";
import { useStudy } from "@/contexts/StudyContext";
import { getDb } from "@/lib/db";
import { supabase, getSupabaseWithToken } from "@/lib/supabaseClient";
import { uid } from "@/utils/helpers";
import {
  concluirRevisaoSubtopico,
} from "@/services/subtopicService";
import { enqueueOperation } from "@/services/queueService";
import { useConfirm } from "@/components/ConfirmDialog";
import { useToast } from "@/hooks/useToast";
import { PlanoDiaCard } from "@/components/PlanoDiaCard";
import { RegistrarEstudoModal } from "@/components/RegistrarEstudoModal";
import { useAtividadeGlobal } from "@/hooks/useAtividadeGlobal";
import { StudyPlanHub } from "@/components/study-plan";
import { useRevisoesSubtopico } from "@/hooks/useRevisoesSubtopico";
import { useCalendarCheckins } from "@/hooks/useStudyRats";
import { CheckinDayThumb } from "@/components/study-rats/CheckinDayThumb";
import { CheckinDayPanel } from "@/components/study-rats/CheckinDayPanel";
import { CheckinDetailViewer } from "@/components/study-rats/CheckinDetailViewer";
import { useNavigate, useSearchParams } from "react-router-dom";
import type { StudyCalendarEntry } from "@/types/studyRats";
import { parseLocalDate } from "@/utils/date";

interface Revisao {
  id: string;
  user_id: string;
  topico_id: string;
  topicName: string;
  discipline: string;
  review_level: number;
  nextReviewDate: string;
  lastStudyDate: string;
  completedAt: string | null;
  createdAt: string;
  updated_at: string;
}

interface RevisaoUnificada {
  id: string;
  kind: 'topico' | 'subtopico';
  topicName: string;
  review_level: number;
  nextReviewDate: string;
  completedAt: string | null;
}

const REVISAO_CORES: Record<number, string> = {
  1: "#FE7802",
  2: "#E8A87C",
  3: "#E0A5C0",
  4: "#D4A88E",
  5: "#C97FA8",
};

function isoToDateKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function CalendarioPage() {
  const confirmDialog = useConfirm();
  const toast = useToast();
  const [registrando, setRegistrando] = useState(false);
  const [searchParams] = useSearchParams();
  // "?subaba=plano" vem do card "Plano de hoje" do Início.
  const [visao, setVisao] = useState<"agenda" | "plano">(searchParams.get("subaba") === "plano" ? "plano" : "agenda");

  const [anoVisivel, setAnoVisivel] = useState(new Date().getFullYear());
  const [mesVisivel, setMesVisivel] = useState(new Date().getMonth());
  const [diaSelecionado, setDiaSelecionado] = useState<number | null>(null);

  const [revisoes, setRevisoes] = useState<Revisao[]>([]);
  const [userId, setUserId] = useState<string | null>(null);

  const [concluindoRevisaoId, setConcluindoRevisaoId] = useState<string | null>(null);

  const navigate = useNavigate();

  // Check-ins do Study Rats (própria usuária)
  const { byDate: checkinsPorDia, loading: checkinsLoading } =
    useCalendarCheckins(anoVisivel, mesVisivel + 1); // hook espera mês 1-12

  const [visualizadorCheckin, setVisualizadorCheckin] = useState<{
    lista: StudyCalendarEntry[];
    index: number;
  } | null>(null);

  const dataSelecionada = diaSelecionado !== null
    ? `${anoVisivel}-${String(mesVisivel + 1).padStart(2, '0')}-${String(diaSelecionado).padStart(2, '0')}`
    : null;

  const { records, deleteRecord, getRecordsForDate } = useStudy();
  const { questoesDoApp, resumoDoMes } = useAtividadeGlobal();

  const { revisoes: revisoesSub, reload: reloadRevisoesSub } = useRevisoesSubtopico(userId);

  useEffect(() => {
    const loadUserId = async () => {
      try {
        const cached = localStorage.getItem('revisaflash_user_id');
        if (cached) { setUserId(cached); return; }
        const { data: { user } } = await supabase.auth.getUser();
        if (user) { setUserId(user.id); localStorage.setItem('revisaflash_user_id', user.id); }
      } catch (e) { console.warn('Não foi possível obter userId:', e); }
    };
    loadUserId();
  }, []);

  const loadRevisoes = useCallback(async () => {
    if (!userId) return;
    try {
      const db = await getDb();
      const result = await db.revisoes.find({ selector: { user_id: userId } }).exec();
      setRevisoes(result.map((doc: any) => doc.toJSON()));
    } catch (error) { console.error('Erro ao carregar revisões:', error); }
  }, [userId]);

  useEffect(() => {
    if (userId) loadRevisoes();
  }, [userId, loadRevisoes]);

  useEffect(() => {
    let timeoutId: NodeJS.Timeout | null = null;
    let isSubscribed = true;
    const subscribeToRevisoes = async () => {
      try {
        const db = await getDb();
        if (!db.collections?.revisoes) return;
        const subscription = db.collections.revisoes.$.subscribe(() => {
          if (timeoutId) clearTimeout(timeoutId);
          timeoutId = setTimeout(() => {
            if (isSubscribed) loadRevisoes();
            timeoutId = null;
          }, 500);
        });
        return () => {
          isSubscribed = false;
          if (timeoutId) clearTimeout(timeoutId);
          subscription.unsubscribe();
        };
      } catch (e) { console.warn('Erro ao configurar listener de revisoes:', e); }
    };
    subscribeToRevisoes();
  }, [loadRevisoes]);

  const handleConcluirRevisao = useCallback(async (revisaoId: string) => {
    if (concluindoRevisaoId === revisaoId) return;
    if (!userId) return;
    setConcluindoRevisaoId(revisaoId);

    try {
      const db = await getDb();
      const now = new Date().toISOString();

      const doc = await db.revisoes.findOne({ selector: { id: revisaoId } }).exec();
      if (!doc) return;

      const revisao = doc.toJSON() as Revisao;
      const nivelAtual = revisao.review_level || 1;
      const topicoId = revisao.topico_id;

      await doc.patch({ completedAt: now, updated_at: now });
      setRevisoes(prev => prev.map(r => r.id === revisaoId ? { ...r, completedAt: now, updated_at: now } : r));

      const niveis = [
        { nivel: 1, dias: 1 }, { nivel: 2, dias: 7 }, { nivel: 3, dias: 15 },
        { nivel: 4, dias: 30 }, { nivel: 5, dias: 60 },
      ];

      let novaRevisao = null;
      if (nivelAtual < 5) {
        const proximoNivel = niveis.find(n => n.nivel === nivelAtual + 1);
        if (proximoNivel) {
          const nextDate = new Date();
          nextDate.setDate(nextDate.getDate() + proximoNivel.dias);
          novaRevisao = {
            id: uid(), user_id: userId, topico_id: topicoId,
            topicName: revisao.topicName, discipline: revisao.discipline,
            review_level: proximoNivel.nivel, nextReviewDate: nextDate.toISOString(),
            lastStudyDate: now, completedAt: null, createdAt: now, updated_at: now,
          };
          await db.revisoes.insert(novaRevisao);
          setRevisoes(prev => [...prev, novaRevisao]);
        }
      }

      let novoStatus = null;
      const topicoDoc = await db.topics.findOne({ selector: { id: topicoId } }).exec();
      if (topicoDoc) {
        const topicoData = topicoDoc.toJSON();
        const allRevisoes = await db.revisoes.find({ selector: { topico_id: topicoId } }).exec();
        const revisoesData = allRevisoes.map((d: any) => d.toJSON());
        const concluidas = revisoesData.filter(r => r.completedAt !== null).length;
        const total = revisoesData.length;

        let novoStatusTemp = topicoData.status;
        if (concluidas >= 1 && (topicoData.status === 'estudando' || topicoData.status === 'nao_estudado')) {
          novoStatusTemp = 'revisado';
        }
        if (total === 5 && concluidas === 5) novoStatusTemp = 'dominado';

        if (novoStatusTemp !== topicoData.status) {
          await topicoDoc.patch({ status: novoStatusTemp, updated_at: now });
          novoStatus = novoStatusTemp;
        }
      }

      try {
        const supabaseClient = await getSupabaseWithToken();
        await supabaseClient.from('revisoes').update({ completedAt: now, updated_at: now }).eq('id', revisaoId);
        if (novaRevisao) await supabaseClient.from('revisoes').insert(novaRevisao);
        if (novoStatus) await supabaseClient.from('topics').update({ status: novoStatus, updated_at: now }).eq('id', topicoId);
      } catch (supabaseError) {
        await enqueueOperation('update', 'revisoes', { id: revisaoId, completedAt: now, updated_at: now });
        if (novaRevisao) await enqueueOperation('create', 'revisoes', novaRevisao);
        if (novoStatus) await enqueueOperation('update', 'topics', { id: topicoId, status: novoStatus, updated_at: now });
      }

      await loadRevisoes();
    } catch (error) {
      console.error('❌ Erro ao concluir revisão:', error);
    } finally {
      setConcluindoRevisaoId(null);
    }
  }, [userId, loadRevisoes, concluindoRevisaoId]);

  const handleConcluirRevisaoSubtopico = useCallback(async (revisaoId: string) => {
    if (concluindoRevisaoId === revisaoId) return;
    if (!userId) return;
    setConcluindoRevisaoId(revisaoId);
    try {
      await concluirRevisaoSubtopico(revisaoId, userId);
      await reloadRevisoesSub();
    } catch (error) {
      console.error('❌ Erro ao concluir revisão de subtópico:', error);
      toast.error('Não foi possível concluir a revisão.');
    } finally {
      setConcluindoRevisaoId(null);
    }
  }, [userId, concluindoRevisaoId, reloadRevisoesSub, toast]);

  const mesAnterior = () => {
    if (mesVisivel === 0) { setMesVisivel(11); setAnoVisivel(anoVisivel - 1); }
    else setMesVisivel(mesVisivel - 1);
    setDiaSelecionado(null);
  };

  const mesSeguinte = () => {
    if (mesVisivel === 11) { setMesVisivel(0); setAnoVisivel(anoVisivel + 1); }
    else setMesVisivel(mesVisivel + 1);
    setDiaSelecionado(null);
  };

  const irParaHoje = () => {
    const hoje = new Date();
    setAnoVisivel(hoje.getFullYear());
    setMesVisivel(hoje.getMonth());
    setDiaSelecionado(hoje.getDate());
  };

  const hoje = new Date();
  const anoAtual = hoje.getFullYear();
  const mesAtual = hoje.getMonth();
  const diaAtual = hoje.getDate();

  const primeiroDia = new Date(anoVisivel, mesVisivel, 1).getDay();
  const diasNoMes = new Date(anoVisivel, mesVisivel + 1, 0).getDate();
  const cells: (number | null)[] = [];
  for (let i = 0; i < primeiroDia; i++) cells.push(null);
  for (let d = 1; d <= diasNoMes; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  const monthStats = resumoDoMes(anoVisivel, mesVisivel);

  const daysWithStudy: Record<number, { teorico?: boolean; pratico?: boolean }> = {};
  for (let d = 1; d <= diasNoMes; d++) {
    const dateStr = `${anoVisivel}-${String(mesVisivel + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const dayRecords = getRecordsForDate(dateStr);
    if (dayRecords.length > 0 || questoesDoApp[dateStr]) {
      daysWithStudy[d] = {
        teorico: dayRecords.some(r => r.type === 'teorico'),
        pratico: dayRecords.some(r => r.type === 'pratico') || Boolean(questoesDoApp[dateStr]),
      };
    }
  }

  const registrosDoDia = dataSelecionada ? getRecordsForDate(dataSelecionada) : [];
  const dataFormatada = dataSelecionada
    ? parseLocalDate(dataSelecionada).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })
    : '';

  const revisoesDoDia: RevisaoUnificada[] = useMemo(() => {
    if (!dataSelecionada) return [];
    const lista: RevisaoUnificada[] = [
      ...revisoes
        .filter(r => !r.completedAt && r.nextReviewDate && isoToDateKey(r.nextReviewDate) === dataSelecionada)
        .map<RevisaoUnificada>(r => ({
          id: r.id,
          kind: 'topico',
          topicName: r.topicName,
          review_level: r.review_level,
          nextReviewDate: r.nextReviewDate,
          completedAt: r.completedAt,
        })),
      ...revisoesSub
        .filter(r => !r.completedAt && r.nextReviewDate && isoToDateKey(r.nextReviewDate) === dataSelecionada)
        .map<RevisaoUnificada>(r => ({
          id: r.id,
          kind: 'subtopico',
          topicName: r.topicName,
          review_level: r.review_level,
          nextReviewDate: r.nextReviewDate,
          completedAt: r.completedAt,
        })),
    ];
    return lista.sort((a, b) => a.review_level - b.review_level);
  }, [revisoes, revisoesSub, dataSelecionada]);

  const handleDeleteRecord = async (id: string) => {
    const ok = await confirmDialog({
      title: "Excluir este registro?",
      description: "O registro de estudo deste dia será removido.",
      confirmText: "Excluir",
      cancelText: "Cancelar",
      destructive: true,
    });
    if (ok) {
      deleteRecord(id);
      toast.success("Registro excluído");
    }
  };

  const nomeMes = new Date(anoVisivel, mesVisivel).toLocaleString('pt-BR', { month: 'long' });
    const tituloMes = `${nomeMes.charAt(0).toUpperCase() + nomeMes.slice(1)} ${anoVisivel}`;
    const isDiaSelecionadoHoje = diaSelecionado === diaAtual && anoVisivel === anoAtual && mesVisivel === mesAtual;
    const tituloSidebar = isDiaSelecionadoHoje
      ? `Hoje, ${String(diaAtual).padStart(2, '0')}/${String(mesAtual + 1).padStart(2, '0')}`
      : dataFormatada;

    return (
      <AppShell breadcrumb="Calendário" title="Agenda de estudos">
        {/* SUB-ABAS DO CALENDÁRIO */}
        <div className="mb-6 flex border-b border-border gap-6">
          <button
            onClick={() => setVisao("agenda")}
            className={`pb-2 text-sm font-medium transition-colors border-b-2 ${
              visao === "agenda" ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            Agenda
          </button>
          <button
            onClick={() => setVisao("plano")}
            className={`pb-2 text-sm font-medium transition-colors border-b-2 ${
              visao === "plano" ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            Plano de Estudos
          </button>
        </div>

        {visao === "plano" ? (
          userId ? (
            <StudyPlanHub userId={userId} />
          ) : (
            <p>Carregando...</p>
          )
        ) : (
          // TELA DA AGENDA (CALENDÁRIO NORMAL)
          <div id="calendario-header">
            {registrando && (
              <RegistrarEstudoModal dataInicial={dataSelecionada ?? undefined} onClose={() => setRegistrando(false)} />
            )}

            <div className="mb-4 flex justify-end">
              {/* 🔥 ETIQUETA ADICIONADA AQUI: cal-registrar */}
              <button
                onClick={() => setRegistrando(true)}
                data-tour="cal-registrar"
                className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 transition-opacity"
              >
                <Plus className="h-4 w-4" /> Registrar estudo
              </button>
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              <section className="rf-card p-5 lg:col-span-2">
                <header className="mb-5 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <h2 className="font-display text-lg font-bold">{tituloMes}</h2>
                    {/* 🔥 ETIQUETA ADICIONADA AQUI: cal-mes */}
                    <div className="flex items-center gap-1" data-tour="cal-mes">
                      <button onClick={mesAnterior} className="grid h-7 w-7 place-items-center rounded-md border border-border hover:bg-white/5" aria-label="Mês anterior">
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>
                      <button onClick={mesSeguinte} className="grid h-7 w-7 place-items-center rounded-md border border-border hover:bg-white/5" aria-label="Próximo mês">
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                      <button onClick={irParaHoje} className="ml-1 rounded-full border border-border px-3 py-1 text-[11px] font-medium text-foreground/60 hover:bg-white/5">
                        Hoje
                      </button>
                    </div>
                  </div>
                </header>

                {/* 🔥 ETIQUETA ADICIONADA AQUI: cal-dias */}
                <div className="grid grid-cols-7 gap-2" data-tour="cal-dias">
                  {["D", "S", "T", "Q", "Q", "S", "S"].map((d, i) => (
                    <div key={i} className="px-2 py-2 text-center text-[10px] font-medium tracking-widest text-foreground/40">
                      {d}
                    </div>
                  ))}
                  {cells.map((d, i) => {
                    if (!d) return <div key={i} className="aspect-square sm:aspect-auto sm:h-[68px]" />;
                    const e = daysWithStudy[d];
                    const isHoje = d === diaAtual && anoVisivel === anoAtual && mesVisivel === mesAtual;
                    const isSelecionado = d === diaSelecionado;

                    // Check-ins deste dia
                    const dataDia = `${anoVisivel}-${String(mesVisivel + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                    const checkinsDia = checkinsPorDia[dataDia] ?? [];
                    const primeiroCheckin = checkinsDia[0];
                    const primeiraFotoUrl = primeiroCheckin?.photos?.[0]?.url ?? null;
                    const temFoto = !checkinsLoading && Boolean(primeiraFotoUrl);

                    return (
                      <button
                        key={i}
                        onClick={() => setDiaSelecionado(d)}
                        className={[
                          "relative transition-all aspect-square w-full text-left",
                          temFoto
                            ? [
                                "rounded-full p-0 sm:h-[68px] sm:w-[68px] sm:mx-auto text-white",
                                isSelecionado
                                  ? "ring-2 ring-primary ring-offset-2 ring-offset-background"
                                  : isHoje
                                  ? "ring-1 ring-primary/60 ring-offset-1 ring-offset-background"
                                  : "hover:brightness-110",
                              ].join(" ")
                            : [
                                "rounded-2xl p-2 sm:aspect-auto sm:h-[68px]",
                                isSelecionado
                                  ? "bg-primary text-primary-foreground"
                                  : isHoje
                                  ? "bg-surface-2/60 ring-1 ring-inset ring-primary/50 hover:bg-accent/40 text-foreground/80"
                                  : "bg-surface-2/60 hover:bg-accent/40 text-foreground/80",
                              ].join(" "),
                        ].join(" ")}
                      >
                        <span
                          className={
                            temFoto
                              ? "absolute inset-0 z-10 grid place-items-center text-sm font-bold tabular-nums text-white"
                              : [
                                  "text-xs font-medium tabular-nums",
                                  isSelecionado ? "" : "text-foreground/80",
                                ].join(" ")
                          }
                          style={temFoto ? { textShadow: "0 1px 3px rgba(0,0,0,.85)" } : undefined}
                        >
                          {d}
                        </span>
                        {e && !temFoto && (
                          <div className="absolute bottom-1.5 left-2 flex gap-1">
                            {e.teorico && <span className={`h-1.5 w-1.5 rounded-full ${isSelecionado ? "bg-white" : "bg-primary"}`} />}
                            {e.pratico && <span className={`h-1.5 w-1.5 rounded-full ${isSelecionado ? "bg-white" : "bg-accent"}`} />}
                          </div>
                        )}
                        {/* Foto do check-in: círculo cheio com o número por cima; sem foto, miniatura no canto */}
                        {checkinsDia.length > 0 && (
                          <CheckinDayThumb
                            checkins={checkinsDia}
                            firstPhotoUrl={primeiraFotoUrl}
                            loading={checkinsLoading}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-4 text-[11px] text-foreground/50">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-primary" /> Teórico
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-accent" /> Prático
                  </span>
                  <span className="ml-auto text-foreground/40">
                    Clique em um dia para ver os registros
                  </span>
                </div>
              </section>

              <aside className="space-y-4">
                {/* AQUI ESTÁ A CORREÇÃO DO PLANO DIA CARD COM A NOVA PROP */}
                <PlanoDiaCard 
                  data={dataSelecionada ?? undefined} 
                  onAbrirGerenciamento={() => setVisao("plano")} 
                />

                <div className="rf-card p-5">
                  <div className="mb-4 flex items-center justify-between">
                    <h3 className="font-display text-sm font-bold">
                      {diaSelecionado !== null ? tituloSidebar : "Selecione um dia"}
                    </h3>
                    {diaSelecionado !== null && (
                      <button onClick={() => setDiaSelecionado(null)} className="text-foreground/40 hover:text-foreground transition-colors" aria-label="Limpar seleção">
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  {diaSelecionado !== null ? (
                    <>
                      {revisoesDoDia.length > 0 && (
                        <ul className="space-y-2">
                          {revisoesDoDia.map((rev) => {
                            const cor = REVISAO_CORES[rev.review_level] || "#E8A87C";
                            const onClick = rev.kind === 'topico'
                              ? () => handleConcluirRevisao(rev.id)
                              : () => handleConcluirRevisaoSubtopico(rev.id);
                            return (
                              <li key={`${rev.kind}-${rev.id}`}>
                                <button
                                  onClick={onClick}
                                  disabled={concluindoRevisaoId === rev.id}
                                  className="w-full flex items-center justify-between gap-3 rounded-full bg-background/40 px-4 py-2.5 hover:bg-background/60 transition-colors text-left disabled:opacity-50"
                                >
                                  <span className="truncate text-sm font-medium">
                                    {rev.topicName}
                                  </span>
                                  <span
                                    className="shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold"
                                    style={{ backgroundColor: cor, color: '#290E1F' }}
                                    title={rev.kind === 'subtopico' ? 'Revisão de subtópico' : 'Revisão de tópico'}
                                  >
                                    {concluindoRevisaoId === rev.id ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : (
                                      `Revisão D${rev.review_level}`
                                    )}
                                  </span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}

                      {registrosDoDia.length > 0 && (
                        <div className={revisoesDoDia.length > 0 ? "border-t border-border/60 pt-4 mt-4" : ""}>
                          <p className="text-xs text-foreground/45 mb-2 flex items-center gap-1.5">
                            <BookOpen className="h-3 w-3" />
                            {registrosDoDia.length} registro{registrosDoDia.length !== 1 ? 's' : ''} de estudo
                          </p>
                          <ul className="space-y-2">
                            {registrosDoDia.map((r) => (
                              <li
                                key={r.id}
                                className="flex items-center gap-3 rounded-xl border border-border/60 bg-background/40 p-3 group"
                              >
                                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary/10 text-[10px] font-semibold text-primary">
                                  {r.discipline.slice(0, 2).toUpperCase()}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="truncate text-sm font-medium">{r.discipline}</div>
                                  <div className="truncate text-[11px] text-foreground/45">
                                    {new Date(r.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                                    {r.questionsCount ? ` · ${r.questionsCount} questões` : ''}
                                    {r.duration ? ` · ${r.duration}min` : ''}
                                  </div>
                                  {r.topic && (
                                    <div className="truncate text-[11px] text-foreground/55">
                                      {r.topic}
                                    </div>
                                  )}
                                </div>
                                <button
                                  onClick={() => handleDeleteRecord(r.id)}
                                  className="text-foreground/30 hover:text-destructive transition-colors md:opacity-0 md:group-hover:opacity-100"
                                  aria-label="Excluir registro"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Check-ins de estudo do Study Rats (depois de registrosDoDia, dentro do rf-card) */}
                      {(() => {
                        const checkinsDoDia = dataSelecionada ? (checkinsPorDia[dataSelecionada] ?? []) : [];
                        if (checkinsDoDia.length > 0) {
                          return (
                            <CheckinDayPanel
                              checkins={checkinsDoDia}
                              onOpenCheckin={(c) => {
                                const index = checkinsDoDia.findIndex((item) => item.id === c.id);
                                setVisualizadorCheckin({ lista: checkinsDoDia, index });
                              }}
                              onIrParaComunidade={() => {
                                navigate("/comunidade?tab=studyrats");
                              }}
                            />
                          );
                        }
                        return null;
                      })()}

                      {dataSelecionada && questoesDoApp[dataSelecionada] && (
                        <p className="mt-3 rounded-xl border border-border/60 bg-background/40 p-3 text-sm">
                          {questoesDoApp[dataSelecionada].total} questões no Banco/listas · {questoesDoApp[dataSelecionada].acertos} acertos
                        </p>
                      )}

                      {(() => {
                        const checkinsDoDia = dataSelecionada ? (checkinsPorDia[dataSelecionada] ?? []) : [];
                        if (revisoesDoDia.length === 0 && registrosDoDia.length === 0 && checkinsDoDia.length === 0 && dataSelecionada && !questoesDoApp[dataSelecionada]) {
                          return (
                            <p className="text-center text-sm text-foreground/40 py-6">
                              Nenhum estudo ou revisão neste dia.
                            </p>
                          );
                        }
                        return null;
                      })()}
                    </>
                  ) : (
                    <div className="flex min-h-[100px] items-center justify-center text-center">
                      <p className="text-sm text-foreground/40">
                        Clique em um dia no calendário<br />
                        para ver os registros e revisões.
                      </p>
                    </div>
                  )}
                </div>

                <div className="rf-card p-5">
                  <h3 className="mb-3 font-display text-sm font-semibold">
                    Resumo de {nomeMes}
                  </h3>
                  <dl className="grid grid-cols-2 gap-3 text-center">
                    <Stat label="Dias estudados" value={String(monthStats.dias)} />
                    <Stat label="Horas totais" value={`${monthStats.horas}h`} />
                    <Stat label="Questões" value={String(monthStats.questoes)} />
                    <Stat label="Acertos" value={`${monthStats.taxaAcerto}%`} />
                  </dl>
                </div>
              </aside>
            </div>
          </div>
        )}

        {/* Visualizador de check-in do Study Rats */}
        {visualizadorCheckin && (
          <CheckinDetailViewer
            checkin={visualizadorCheckin.lista[visualizadorCheckin.index] ?? null}
            onClose={() => setVisualizadorCheckin(null)}
            onPrev={() => {
              const { lista, index } = visualizadorCheckin;
              if (index > 0) setVisualizadorCheckin({ lista, index: index - 1 });
            }}
            onNext={() => {
              const { lista, index } = visualizadorCheckin;
              if (index < lista.length - 1) setVisualizadorCheckin({ lista, index: index + 1 });
            }}
            hasPrev={visualizadorCheckin.index > 0}
            hasNext={visualizadorCheckin.index < visualizadorCheckin.lista.length - 1}
          />
        )}
      </AppShell>
    );
  }

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-background/40 p-3">
      <div className="font-display text-lg font-bold tabular-nums">{value}</div>
      <div className="text-[10px] uppercase tracking-widest text-foreground/40">{label}</div>
    </div>
  );
}
