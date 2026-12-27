// src/components/FloatingSessionCard.tsx
// Cartão flutuante da sessão de estudo. Fica montado na raiz do roteador, então acompanha
// a usuária em qualquer página (inclusive dentro da aula). Tem Iniciar, Pausar/Continuar,
// Cancelar e Finalizar, iguais aos da aba Sessões, e pode ser minimizado.
// Fica escondido na própria aba Sessões (que já tem tudo isso na tela).

import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Play, Pause, Square, X, Minimize2, Maximize2, Timer } from "lucide-react";
import { useActiveSession } from "@/contexts/ActiveSessionContext";
import { usePomodoro, MODE_LABEL, formatClock } from "@/contexts/PomodoroContext";
import { useStudyLaunch } from "@/contexts/StudyLaunchContext";
import { useConfirm } from "@/components/ConfirmDialog";
import { useToast } from "@/hooks/useToast";
import { useFinalizarComOrigem } from "@/hooks/useFinalizarComOrigem";
import { FinalizarSessaoDialog } from "@/components/FinalizarSessaoDialog";
import type { StudyType } from "@/contexts/StudyContext";

function formatHMS(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = String(Math.floor(s / 3600)).padStart(2, "0");
  const m = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const sec = String(s % 60).padStart(2, "0");
  return `${h}:${m}:${sec}`;
}

export function FloatingSessionCard() {
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const session = useActiveSession();
  const pomo = usePomodoro();
  const launch = useStudyLaunch();
  const finalizarComOrigem = useFinalizarComOrigem();

  const [finalizarOpen, setFinalizarOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const livreAtiva = session.status !== "idle";
  const pomoAtiva = pomo.status !== "idle";
  const algumaAtiva = livreAtiva || pomoAtiva;
  const naAbaSessoes = location.pathname.startsWith("/sessoes");

  // Cronômetro livre que terminou/foi cancelado por outro lugar (ex.: aba Sessões): fecha o cartão.
  const livreAntes = useRef(livreAtiva);
  useEffect(() => {
    if (livreAntes.current && !livreAtiva && launch.cardMode === "livre") launch.closeCard();
    livreAntes.current = livreAtiva;
  }, [livreAtiva, launch]);

  const visivel = (algumaAtiva || launch.cardOpen) && !naAbaSessoes;
  if (!visivel) return null;

  // Qual motor o cartão está mostrando
  const modo = pomoAtiva ? "pomodoro" : livreAtiva ? "livre" : launch.cardMode;
  const isPomo = modo === "pomodoro";
  const idle = !algumaAtiva;
  const running = isPomo ? pomo.status === "running" : session.status === "running";
  const paused = isPomo ? pomo.status === "paused" : session.status === "paused";
  const emFoco = isPomo ? pomo.mode === "focus" : true;

  const tempo = idle
    ? isPomo
      ? formatClock(pomo.remainingSeconds)
      : "00:00:00"
    : isPomo
      ? formatClock(pomo.remainingSeconds)
      : formatHMS(session.elapsedSeconds);

  const rotulo = isPomo ? `Pomodoro · ${MODE_LABEL[pomo.mode]}` : "Cronômetro livre";
  const temDisciplina = session.discipline.trim() !== "";

  // ---------- Ações ----------
  const handleStart = () => {
    if (!temDisciplina) {
      toast.error("Escolha uma disciplina antes de iniciar.", {
        description: "Abra a aba Sessões para escolher.",
      });
      return;
    }
    if (isPomo) {
      if (session.status !== "idle") {
        toast.error("Finalize ou cancele o cronômetro livre antes de iniciar o Pomodoro.");
        return;
      }
      pomo.start({ discipline: session.discipline, topic: session.topic, link: session.link });
    } else {
      session.start();
    }
  };

  const handlePause = () => (isPomo ? pomo.pause() : session.pause());
  const handleResume = () => (isPomo ? pomo.resume() : session.resume());

  const handleCancel = async () => {
    const ok = await confirm({
      title: "Cancelar sessão?",
      description: "O tempo será descartado e nada será salvo.",
      confirmText: "Sim, cancelar",
      cancelText: "Voltar",
      destructive: true,
    });
    if (!ok) return;
    try {
      if (isPomo) {
        if (pomo.mode === "focus") await pomo.stopFocus(false);
        else pomo.cancel();
      } else {
        session.cancel();
      }
    } finally {
      launch.clearOrigin(); // cancelou: a atividade do calendário continua pendente
      toast.success("Sessão cancelada.");
    }
  };

  const handleFinalizar = async () => {
    if (!isPomo) {
      setFinalizarOpen(true);
      return;
    }
    const minutos = Math.round(pomo.focusedSeconds / 60);
    if (minutos < 1) {
      toast.info("Menos de 1 minuto de foco.", {
        description: "Use Cancelar para descartar esta sessão.",
      });
      return;
    }
    const ok = await confirm({
      title: "Finalizar e salvar o foco?",
      description: `${minutos} min de foco serão salvos no histórico.`,
      confirmText: "Salvar",
      cancelText: "Voltar",
    });
    if (!ok) return;
    let salvo: { disciplina: string; minutos: number } | null = null;
    try {
      // Lê a disciplina ANTES de parar (parar zera o estado)
      const disciplina = session.discipline;
      const gravados = await pomo.stopFocus(true);
      launch.closeCard();
      if (gravados >= 1) {
        toast.success(`Foco salvo: ${gravados} min.`);
        salvo = { disciplina, minutos: gravados };
      }
    } catch (err) {
      console.error(err);
      toast.error("Não foi possível salvar o foco.", {
        description: "Tente novamente. O tempo continua guardado.",
      });
    }
    if (salvo) await finalizarComOrigem(salvo);
  };

  const handleConfirmFinalizar = async (type: StudyType, observations?: string, questoes?: { questionsCount: number; correctCount: number; wrongCount: number }) => {
    setSaving(true);
    let salva: { disciplina: string; minutos: number } | null = null;
    try {
      // Lê a disciplina ANTES de finalizar (finalize zera a sessão)
      const disciplina = session.discipline;
      const minutos = await session.finalize({ type, observations, ...questoes });
      salva = { disciplina, minutos };
      toast.success("Sessão salva com sucesso!");
      setFinalizarOpen(false);
      launch.closeCard();
    } catch (err) {
      console.error(err);
      toast.error("Não foi possível salvar a sessão.", {
        description: "Tente novamente. Se estiver offline, será sincronizado depois.",
      });
    } finally {
      setSaving(false);
    }
    if (salva) await finalizarComOrigem(salva);
  };

  // ---------- Visual ----------
  const posicao =
    "fixed right-4 bottom-24 lg:bottom-20 z-[45]";
  const estiloSeguro = { marginBottom: "env(safe-area-inset-bottom, 0px)" } as const;

  if (launch.cardMinimized) {
    return (
      <>
        <div data-rf-chrome data-rf-flutuante className={posicao} style={estiloSeguro}>
          <button
            type="button"
            onClick={() => launch.setCardMinimized(false)}
            className="rf-card flex items-center gap-2 rounded-full px-3 py-2 text-sm font-semibold shadow-2xl"
            title="Expandir sessão de estudo"
          >
            <Timer className={`h-4 w-4 ${running ? "text-primary" : "text-muted-foreground"}`} />
            <span className="tabular-nums">{tempo}</span>
            {paused && <span className="text-[10px] text-muted-foreground">pausado</span>}
            <Maximize2 className="h-3.5 w-3.5 text-muted-foreground" />
          </button>
        </div>
        {finalizarOpen && renderFinalizar()}
      </>
    );
  }

  function renderFinalizar() {
    return (
      <FinalizarSessaoDialog
        durationLabel={formatHMS(session.elapsedSeconds)}
        discipline={session.discipline}
        topic={session.topic}
        link={session.link}
        saving={saving}
        onConfirm={handleConfirmFinalizar}
        onClose={() => setFinalizarOpen(false)}
      />
    );
  }

  return (
    <>
      <div
        data-rf-chrome
        data-rf-flutuante className={`${posicao} w-[min(20rem,calc(100vw-2rem))] rf-card rounded-2xl p-4 shadow-2xl`}
        style={estiloSeguro}
        role="region"
        aria-label="Sessão de estudo"
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="truncate text-xs font-semibold text-muted-foreground">{rotulo}</p>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => launch.setCardMinimized(true)}
              className="rounded p-1 text-muted-foreground hover:text-foreground"
              aria-label="Minimizar"
              title="Minimizar"
            >
              <Minimize2 className="h-4 w-4" />
            </button>
            {idle && (
              <button
                type="button"
                onClick={() => launch.clearOrigin()}
                className="rounded p-1 text-muted-foreground hover:text-foreground"
                aria-label="Fechar"
                title="Fechar"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">
            {temDisciplina ? session.discipline : "Sem disciplina escolhida"}
          </p>
          {session.topic.trim() && (
            <p className="truncate text-xs text-muted-foreground">{session.topic}</p>
          )}
        </div>

        <p className="my-2 text-center font-display text-4xl font-bold tabular-nums">{tempo}</p>
        <p className="mb-3 text-center text-xs text-muted-foreground">
          {idle && "Pronto para começar"}
          {running && (emFoco ? "Estudando agora" : "Pausa")}
          {paused && "Pausado"}
        </p>

        <div className="flex flex-wrap justify-center gap-2">
          {idle && temDisciplina && (
            <button onClick={handleStart} className="btn-sun flex items-center gap-1.5 px-4 py-2 text-sm">
              <Play className="h-4 w-4" /> Iniciar
            </button>
          )}
          {idle && !temDisciplina && (
            <button
              onClick={() => navigate("/sessoes")}
              className="btn-sun flex items-center gap-1.5 px-4 py-2 text-sm"
            >
              Escolher na aba Sessões
            </button>
          )}
          {running && (
            <button onClick={handlePause} className="btn-sun flex items-center gap-1.5 px-4 py-2 text-sm">
              <Pause className="h-4 w-4" /> Pausar
            </button>
          )}
          {paused && (
            <button onClick={handleResume} className="btn-sun flex items-center gap-1.5 px-4 py-2 text-sm">
              <Play className="h-4 w-4" /> Continuar
            </button>
          )}
          {!idle && emFoco && (
            <button onClick={() => void handleFinalizar()} className="btn-sun flex items-center gap-1.5 px-4 py-2 text-sm">
              <Square className="h-4 w-4" /> Finalizar
            </button>
          )}
          {!idle && (
            <button onClick={() => void handleCancel()} className="btn-ghost flex items-center gap-1.5 px-4 py-2 text-sm">
              <X className="h-4 w-4" /> Cancelar
            </button>
          )}
        </div>
      </div>
      {finalizarOpen && renderFinalizar()}
    </>
  );
}
