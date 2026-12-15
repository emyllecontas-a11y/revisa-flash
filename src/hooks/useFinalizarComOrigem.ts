// src/hooks/useFinalizarComOrigem.ts
// Roda DEPOIS que a sessão de estudo foi salva com sucesso:
//  1) se a sessão veio do calendário, marca aquela ocorrência como Feita
//     (studyPlanService.setOccurrenceStatus: Conteúdo + revisões; as horas já foram gravadas pela sessão);
//  2) guarda o check-in pendente da Comunidade (matéria + minutos);
//  3) esquece a origem (e fecha o cartão flutuante);
//  4) abre a pergunta "Fazer check-in na Comunidade?".
//
// Quem chama precisa ler a disciplina ANTES de finalizar/parar a sessão (o estado é zerado
// no salvamento) e passar os minutos que foram realmente gravados.
// Um erro ao marcar como Feita NUNCA desfaz a sessão já salva.

import { useCallback } from "react";
import { useStudyLaunch } from "@/contexts/StudyLaunchContext";
import { useErrors } from "@/contexts/ErrorContext";
import { useToast } from "@/hooks/useToast";
import { studyPlanService } from "@/services/studyPlanService";
import { mensagemConteudo } from "@/utils/avisoConteudo";

export interface SessaoSalva {
  /** Disciplina da sessão (lida antes de finalizar). */
  disciplina: string;
  /** Minutos gravados no histórico. */
  minutos: number;
}

export function useFinalizarComOrigem() {
  const launch = useStudyLaunch();
  const { userId } = useErrors();
  const toast = useToast();

  const {
    origin, setPendingCheckin, clearOrigin, openCheckinPrompt,
  } = launch;

  return useCallback(
    async ({ disciplina, minutos }: SessaoSalva): Promise<void> => {
      // (b) Marca a atividade do calendário como Feita
      if (origin && origin.status !== "done") {
        try {
          if (!userId) throw new Error("Usuária não identificada.");
          let aviso: string | null = null;
          await studyPlanService.setOccurrenceStatus(
            userId,
            { ...origin, status: origin.status },
            "done",
            (r) => { aviso = mensagemConteudo(r); },
          );
          toast.success("Atividade marcada como feita.", {
            description: aviso ?? undefined,
          });
        } catch (err) {
          console.error("[useFinalizarComOrigem] Falha ao marcar a atividade como feita:", err);
          toast.error("Sessão salva, mas não consegui marcar a atividade como feita", {
            description: "Marque como Feita pelo calendário.",
          });
        }
      }

      // (c) Guarda o check-in pendente (a disciplina e os minutos já foram lidos pelo chamador)
      setPendingCheckin({ materia: disciplina.trim(), minutes: Math.max(1, Math.round(minutos)) });

      // (d) Esquece a origem
      clearOrigin();

      // (e) Pergunta sobre o check-in
      openCheckinPrompt();
    },
    [origin, userId, toast, setPendingCheckin, clearOrigin, openCheckinPrompt],
  );
}
