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
import { loadTopicsForDiscipline, loadTopicById } from "@/services/sessionTopics";
import { getAulasDoUsuario } from "@/services/aulaService";
import {
  acharDisciplina,
  acharDisciplinaPeloTema,
  acharTopico,
  candidatosDeTopico,
  ehOdontologia,
  normalizar,
  resolverRotaAula,
  type AulaBasica,
  type RotaAula,
} from "@/services/studyLaunchResolver";
import type { StudyPlanEvent } from "@/utils/generateWeekSchedule";
import "./study-plan.css";

type Modo = "livre" | "pomodoro";
type Acao = "sessao" | "aula";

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
  const [acao, setAcao] = useState<Acao>("sessao");

  const sessaoAtiva = session.status !== "idle" || pomo.status !== "idle";

  const irParaSessaoAtual = () => {
    navigate("/sessoes");
    onStarted();
  };

  const RANK_ROTA: Record<RotaAula["nivel"], number> = { todas: 0, disciplina: 1, topico: 2, subtopico: 3 };

  const descobrirRotaAula = async (nomeDisciplina: string, nomeTopico: string): Promise<RotaAula> => {
    if (!userId) return { url: "/aulas", nivel: "todas" };
    try {
      const lista = await getAulasDoUsuario(userId);
      const basicas: AulaBasica[] = lista.map((a, i) => ({
        id: a.id,
        titulo: a.titulo,
        disciplina: a.disciplina || "Outras Disciplinas",
        assunto: a.assunto || "Geral",
        subassunto: a.subassunto?.trim() ? a.subassunto.trim() : null,
        ordem: a.ordem ?? i + 1,
      }));
      // 1) Pelo que foi achado no app (ex.: disciplina Periodontia). 2) Pelo texto do evento
      //    (ex.: Odontologia > tópico Periodontia). Vale a rota mais específica.
      const peloApp = nomeDisciplina
        ? resolverRotaAula({ ...event, discipline: nomeDisciplina, topicName: nomeTopico || event.topicName }, basicas)
        : null;
      const peloEvento = resolverRotaAula(event, basicas);
      if (!peloApp) return peloEvento;
      return RANK_ROTA[peloApp.nivel] >= RANK_ROTA[peloEvento.nivel] ? peloApp : peloEvento;
    } catch (err) {
      console.error("[IniciarAtividade] Erro ao carregar aulas:", err);
      return { url: "/aulas", nivel: "todas" };
    }
  };

  const avisarNivel = (rota: RotaAula) => {
    // Achou o tópico: abre a lista de aulas dele e a usuária escolhe a aula. Sem aviso.
    if (rota.nivel === "topico" || rota.nivel === "subtopico") return;
    const mensagem =
      rota.nivel === "disciplina"
        ? "Não achei o tópico nas aulas; abri a disciplina."
        : "Não achei aulas para esta atividade; abri a lista de disciplinas.";
    toast.info(mensagem, { description: "O cartão da sessão está no canto da tela." });
  };

  const preparar = async (modo: Modo) => {
    setPreparando(true);
    try {
      // 1) Disciplina e tópico, da fonte mais segura para a menos segura:
      //    a) tópico ligado ao evento (traz a disciplina dele junto);
      //    b) tema do calendário que é o nome de uma disciplina cadastrada (ex.: Periodontia);
      //    c) disciplina da tarefa (ex.: Odontologia), casada por nome normalizado.
      let disc: (typeof disciplines)[number] | null = null;
      let topico = "";
      if (event.topicId && userId) {
        try {
          const ligado = await loadTopicById(event.topicId);
          const d = ligado ? disciplines.find((x) => x.id === ligado.disciplineId) : undefined;
          if (ligado && d) {
            disc = d;
            topico = ligado.name;
          }
        } catch (err) {
          console.error("[IniciarAtividade] Erro ao buscar o tópico ligado:", err);
        }
      }
      if (!disc) disc = acharDisciplinaPeloTema(event.theme, disciplines);
      if (!disc) disc = acharDisciplina(event.discipline || event.taskName, disciplines);

      // 2) Tópico: tenta achar o cadastrado; se não achar, usa o texto do evento
      //    (menos o que é só o nome da própria disciplina).
      const candidatos = candidatosDeTopico(event);
      if (!topico && disc && userId) {
        try {
          const lista = await loadTopicsForDiscipline(disc.id, userId);
          for (const texto of candidatos) {
            const achado = acharTopico(texto, lista);
            if (achado) {
              topico = achado.name;
              break;
            }
          }
        } catch (err) {
          console.error("[IniciarAtividade] Erro ao carregar tópicos:", err);
        }
      }
      if (!topico) {
        topico =
          candidatos.find((c) => !disc || normalizar(c) !== normalizar(disc.name)) ?? "";
      }

      const nomeDisciplina = disc?.name ?? "";
      if (!disc) {
        toast.info("Não encontrei a disciplina deste evento", {
          description: "Escolha a disciplina na aba Sessões antes de iniciar.",
        });
      }

      // 3) Preenche os campos da aba Sessões (sem iniciar). Os dois modos leem
      //    disciplina/tópico/vínculo dos mesmos seletores (ActiveSessionContext).
      //    Odontologia (Periodontia, Cirurgia...): só a disciplina, sem tópico no cronômetro.
      //    O tópico achado continua valendo para abrir a lista de aulas.
      const topicoNaSessao = nomeDisciplina && !ehOdontologia(event, nomeDisciplina) ? topico : "";
      session.setDiscipline(nomeDisciplina);
      session.setTopic(topicoNaSessao);
      session.setLink("Sem vínculo");
      if (modo === "pomodoro") {
        pomo.setTarget({
          discipline: nomeDisciplina,
          topic: topicoNaSessao,
          link: "Sem vínculo",
        });
      }

      // 4) Guarda de onde veio e deixa a aba Sessões já no modo escolhido
      launch.setOrigin(event);
      try {
        localStorage.setItem("revisaflash_sessoes_view", modo);
      } catch { /* ignore */ }

      if (acao === "aula") {
        // Abre a aula e deixa o cartão flutuante (parado) acompanhando a usuária
        const rota = await descobrirRotaAula(nomeDisciplina, topico);
        launch.openCard(modo);
        avisarNivel(rota);
        navigate(rota.url);
      } else {
        launch.closeCard();
        navigate("/sessoes");
      }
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
                <button
                  type="button"
                  onClick={() => setAcao("sessao")}
                  disabled={preparando}
                  className={`flex w-full items-center gap-3 rounded-lg border p-3 text-left transition-colors ${
                    acao === "sessao"
                      ? "border-primary/60 bg-primary/10"
                      : "border-border/50 bg-muted/20 hover:bg-muted/40"
                  }`}
                >
                  <Play className="h-4 w-4 shrink-0 text-primary" />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">Só sessão</span>
                    <span className="block text-[11px] text-muted-foreground">
                      Abre a aba Sessões com disciplina e tópico preenchidos.
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setAcao("aula")}
                  disabled={preparando}
                  className={`flex w-full items-center gap-3 rounded-lg border p-3 text-left transition-colors ${
                    acao === "aula"
                      ? "border-primary/60 bg-primary/10"
                      : "border-border/50 bg-muted/20 hover:bg-muted/40"
                  }`}
                >
                  <BookOpen className="h-4 w-4 shrink-0 text-primary" />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">Abrir aula + sessão</span>
                    <span className="block text-[11px] text-muted-foreground">
                      Abre o tópico (lista de aulas) para você escolher, com um cartão de sessão no canto da tela.
                    </span>
                  </span>
                </button>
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
