// src/components/FinalizarSessaoDialog.tsx
// Resumo + tipo de estudo + observações, usado ao finalizar o cronômetro livre pelo
// cartão flutuante. Visual igual ao "Resumo da sessão" da aba Sessões.

import { useState } from "react";
import { X } from "lucide-react";
import type { StudyType } from "@/contexts/StudyContext";
import { CamposQuestoes, lerQuestoes } from "@/components/CamposQuestoes";
import { useToast } from "@/hooks/useToast";

interface FinalizarSessaoDialogProps {
  durationLabel: string;
  discipline: string;
  topic: string;
  link: string;
  saving: boolean;
  onConfirm: (type: StudyType, observations?: string, questoes?: { questionsCount: number; correctCount: number; wrongCount: number }) => void;
  onClose: () => void;
}

const field = "w-full min-w-0 rounded-xl border border-input bg-muted px-3 py-2 text-sm";

export function FinalizarSessaoDialog({
  durationLabel,
  discipline,
  topic,
  link,
  saving,
  onConfirm,
  onClose,
}: FinalizarSessaoDialogProps) {
  const [type, setType] = useState<StudyType>("teorico");
  const [obs, setObs] = useState("");
  const [feitas, setFeitas] = useState("");
  const [acertos, setAcertos] = useState("");
  const toast = useToast();

  const confirmar = () => {
    if (type !== "pratico") return onConfirm(type, obs.trim() || undefined);
    const questoes = lerQuestoes(feitas, acertos);
    if (typeof questoes === "string") { toast.error(questoes); return; }
    onConfirm(type, obs.trim() || undefined, questoes);
  };

  return (
    <div
      className="fixed inset-0 z-[70] grid place-items-center bg-background/80 p-4"
      onClick={() => !saving && onClose()}
    >
      <div
        className="w-full max-w-md space-y-3 rounded-3xl rf-card p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">Resumo da sessão</h2>
          <button onClick={() => !saving && onClose()} disabled={saving} aria-label="Fechar">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-1 rounded-2xl bg-muted p-3 text-sm">
          <p><b>Duração:</b> {durationLabel}</p>
          <p><b>Disciplina:</b> {discipline || "—"}</p>
          {topic.trim() && <p><b>Conteúdo:</b> {topic}</p>}
          {link && link !== "Sem vínculo" && <p><b>Vínculo:</b> {link}</p>}
        </div>

        <div>
          <p className="mb-1 text-sm font-medium">Tipo de estudo</p>
          <div className="flex gap-2">
            {(["teorico", "pratico"] as StudyType[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={`flex-1 rounded-xl border px-3 py-2 text-sm ${
                  type === t ? "border-primary bg-primary/10 font-semibold" : "border-input"
                }`}
              >
                {t === "teorico" ? "Teórico" : "Prático"}
              </button>
            ))}
          </div>
        </div>

        {type === "pratico" && (
          <CamposQuestoes feitas={feitas} acertos={acertos} onFeitas={setFeitas} onAcertos={setAcertos} />
        )}

        <textarea
          className={field}
          rows={3}
          placeholder="Observações (opcional)"
          value={obs}
          onChange={(e) => setObs(e.target.value)}
        />

        <div className="flex gap-2">
          <button onClick={onClose} disabled={saving} className="btn-ghost flex-1 py-2.5">
            Voltar
          </button>
          <button
            onClick={confirmar}
            disabled={saving}
            className="btn-sun flex-1 py-2.5"
          >
            {saving ? "Salvando…" : "Salvar registro"}
          </button>
        </div>
      </div>
    </div>
  );
}
