// src/components/CheckinPromptDialog.tsx
// Depois de finalizar uma sessão: "Fazer check-in na Comunidade?".
// Fica montado na raiz do roteador (router.tsx), então aparece em qualquer tela,
// mesmo depois que o cartão flutuante some.

import { useNavigate } from "react-router-dom";
import { CalendarCheck, X } from "lucide-react";
import { useStudyLaunch } from "@/contexts/StudyLaunchContext";
import { fmtDuracao } from "@/utils/studyRatsFormat";

export function CheckinPromptDialog() {
  const navigate = useNavigate();
  const launch = useStudyLaunch();
  const pending = launch.pendingCheckin;

  if (!launch.checkinPromptOpen || !pending) return null;

  const resumo = [pending.materia || "Sessão de estudo", fmtDuracao(pending.minutes)].join(" · ");

  const handleAgoraNao = () => {
    launch.closeCheckinPrompt();
    launch.clearPendingCheckin();
  };

  const handleFazer = () => {
    launch.closeCheckinPrompt();
    // O pendingCheckin continua guardado até publicar (é o plano B se faltar algo na URL).
    navigate(
      `/comunidade?tab=studyrats&checkin=1&materia=${encodeURIComponent(pending.materia)}&min=${pending.minutes}`,
    );
  };

  return (
    <div
      className="fixed inset-0 z-[80] grid place-items-center bg-background/80 p-4"
      onClick={handleAgoraNao}
    >
      <div
        className="w-full max-w-sm space-y-4 rounded-3xl rf-card p-6"
        role="dialog"
        aria-modal="true"
        aria-label="Fazer check-in na Comunidade?"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-accent text-accent-foreground">
              <CalendarCheck className="h-5 w-5" />
            </span>
            <h2 className="font-display text-lg font-bold leading-tight">
              Fazer check-in na Comunidade?
            </h2>
          </div>
          <button onClick={handleAgoraNao} aria-label="Fechar" className="text-muted-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="rounded-2xl bg-muted p-3 text-sm">{resumo}</p>

        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <button onClick={handleAgoraNao} className="btn-ghost flex-1 py-2.5">
            Agora não
          </button>
          <button onClick={handleFazer} className="btn-sun flex-1 py-2.5">
            Fazer check-in
          </button>
        </div>
      </div>
    </div>
  );
}
