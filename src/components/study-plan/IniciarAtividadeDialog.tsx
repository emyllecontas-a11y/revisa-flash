// src/components/study-plan/IniciarAtividadeDialog.tsx
// Aberto pelo botão "Iniciar atividade" do calendário. Pergunta o que a usuária quer
// fazer e em qual modo (Cronômetro livre ou Pomodoro), deixa disciplina e tópico
// preenchidos na aba Sessões e leva até lá. A sessão fica PARADA: quem inicia é a usuária.

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { BookOpen, Play, Timer, Hourglass, X, AlertTriangle } from "lucide-react";
import { useToast } from "@/hooks/useToast";
import { useErrors } from "@/contexts/ErrorContext";
import { useActiveSession } from "@/contexts/ActiveSessionContext";
import { usePomodoro } from "@/contexts/PomodoroContext";
import { useStudyLaunch } from "@/contexts/StudyLaunchContext";
import { loadTopicsForDiscipline } from "@/services/sessionTopics";
import { acharDisciplina, acharTopico } from "@/services/studyLaunchResolver";
import type { StudyPlanEvent } from "@/utils/generateWeekSchedule";
import "./study-plan.css";

type Modo = "livre" | "pomodoro";

interface IniciarAtividadeDialogProps {
  event: StudyPlanEvent;
  onClose: () => void;
  /** Chamado depois que a sessão foi preparada e a navegação foi feita. */
  onStarted: () => void;
}

export function IniciarAtividadeDialog({ event, onClose, onStarted }: IniciarAtividadeDialogProps) {
  const navigate = useNavigate();
  const toast = useToast();
  const { disciplines, userId } = useErrors();
  const session = useActiveSession();
  const pomo = usePomodoro();
  const launch = useStudyLaunch();

  const [preparando, setPreparando] = useState(false);

  const sessaoAtiva = session.status !== "idle" || pomo.status !== "idle";

  const irParaSessaoAtual = () => {
    navigate("/sessoes");
    onStarted();
  };

  const preparar = async (modo: Modo) => {
    setPreparando(true);
    try {
      // 1) Disciplina (casamento por nome normalizado)
      const nomeDisc = event.discipline || event.taskName;
      const disc = acharDisciplina(nomeDisc, disciplines);

      // 2) Tópico: tenta achar o cadastrado; se não achar, usa o texto do evento
      const textoTopico = event.topicName || event.lessonTopic || "";
      let topico = textoTopico;
      if (disc && userId) {
        try {
          const lista = await loadTopicsForDiscipline(disc.id, userId);
          const achado =
            acharTopico(event.topicName, lista) ?? acharTopico(event.lessonTopic, lista);
          if (achado) topico = achado.name;
        } catch (err) {
          console.error("[IniciarAtividade] Erro ao carregar tópicos:", err);
        }
      }

      const nomeDisciplina = disc?.name ?? "";
      if (!disc) {
        toast.info("Não encontrei a disciplina deste evento", {
          description: "Escolha a disciplina na aba Sessões antes de iniciar.",
        });
      }

      // 3) Preenche os campos da aba Sessões (sem iniciar). Os dois modos leem
      //    disciplina/tópico/vínculo dos mesmos seletores (ActiveSessionContext).
      session.setDiscipline(nomeDisciplina);
      session.setTopic(nomeDisciplina ? topico : "");
      session.setLink("Sem vínculo");
      if (modo === "pomodoro") {
        pomo.setTarget({
          discipline: nomeDisciplina,
          topic: nomeDisciplina ? topico : "",
          link: "Sem vínculo",
        });
      }

      // 4) Guarda de onde veio e abre a aba Sessões já no modo escolhido
      launch.setOrigin(event);
      try {
        localStorage.setItem("revisaflash_sessoes_view", modo);
      } catch { /* ignore */ }

      navigate("/sessoes");
      onStarted();
    } finally {
      setPreparando(false);
    }
  };

  return (
    <div className="study-plan-scope fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/60 p-4">
      <div className="rf-card relative w-full max-w-md p-6 animate-in fade-in zoom-in-95 duration-150">
        <div className="mb-4 flex items-start justify-between border-b border-border pb-3">
          <div className="min-w-0">
            <p className="text-lg font-semibold">Iniciar atividade</p>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {event.taskName}
              {(event.topicName || event.lessonTopic) &&
                ` · ${event.topicName || event.lessonTopic}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded bg-muted p-1 text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground"
            aria-label="Fechar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {sessaoAtiva ? (
          <div className="space-y-4">
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Já existe uma sessão em andamento. Finalize ou cancele a sessão atual antes de
                iniciar outra atividade.
              </span>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onClose} className="btn-ghost px-3 py-1.5 text-xs">
                Voltar
              </button>
              <button
                type="button"
                onClick={irParaSessaoAtual}
                className="btn-sun px-4 py-1.5 text-xs font-medium"
              >
                Ir para a sessão atual
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">O que você quer fazer?</p>
              <div className="space-y-2">
                <div className="flex items-center gap-3 rounded-lg border border-primary/40 bg-primary/10 p-3">
                  <Play className="h-4 w-4 shrink-0 text-primary" />
                  <div className="min-w-0 text-left">
                    <p className="text-sm font-semibold">Só sessão</p>
                    <p className="text-[11px] text-muted-foreground">
                      Abre a aba Sessões com disciplina e tópico preenchidos.
                    </p>
                  </div>
                </div>
                <div
                  className="flex cursor-not-allowed items-center gap-3 rounded-lg border border-border/50 bg-muted/20 p-3 opacity-60"
                  title="Chega na próxima etapa"
                >
                  <BookOpen className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 text-left">
                    <p className="text-sm font-semibold">Abrir aula + sessão</p>
                    <p className="text-[11px] text-muted-foreground">Em breve.</p>
                  </div>
                </div>
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">Qual modo?</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={preparando}
                  onClick={() => void preparar("livre")}
                  className="flex flex-col items-center gap-1.5 rounded-lg border border-border bg-muted/30 p-3 text-xs font-semibold transition-colors hover:border-primary/50 hover:bg-primary/10 disabled:opacity-60"
                >
                  <Timer className="h-5 w-5 text-primary" />
                  Cronômetro livre
                </button>
                <button
                  type="button"
                  disabled={preparando}
                  onClick={() => void preparar("pomodoro")}
                  className="flex flex-col items-center gap-1.5 rounded-lg border border-border bg-muted/30 p-3 text-xs font-semibold transition-colors hover:border-primary/50 hover:bg-primary/10 disabled:opacity-60"
                >
                  <Hourglass className="h-5 w-5 text-primary" />
                  Pomodoro
                </button>
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">
                O tempo só começa quando você clicar em Iniciar.
              </p>
            </div>

            <div className="flex justify-end border-t border-border pt-3">
              <button type="button" onClick={onClose} className="btn-ghost px-3 py-1.5 text-xs">
                Voltar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
