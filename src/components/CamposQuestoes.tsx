// src/components/CamposQuestoes.tsx
// Campos "questões feitas / acertos", iguais em todos os lugares que registram estudo prático.

const campo = "w-full min-w-0 rounded-xl border border-input bg-muted px-3 py-2 text-sm";
const soNumeros = (v: string) => v.replace(/\D/g, "");

/** Devolve os números prontos para salvar, ou uma mensagem de erro. */
export function lerQuestoes(feitas: string, acertos: string) {
  const total = Number(feitas) || 0;
  const certas = Number(acertos) || 0;
  if (certas > total) return "Os acertos não podem ser mais que as questões feitas.";
  return { questionsCount: total, correctCount: certas, wrongCount: total - certas };
}

export function CamposQuestoes({ feitas, acertos, onFeitas, onAcertos }: {
  feitas: string;
  acertos: string;
  onFeitas: (v: string) => void;
  onAcertos: (v: string) => void;
}) {
  return (
    <div>
      <div className="grid grid-cols-2 gap-2">
        <label className="block min-w-0">
          <span className="mb-1 block text-xs font-medium text-foreground/70">Questões feitas</span>
          <input inputMode="numeric" className={campo} value={feitas} onChange={(e) => onFeitas(soNumeros(e.target.value))} />
        </label>
        <label className="block min-w-0">
          <span className="mb-1 block text-xs font-medium text-foreground/70">Acertos</span>
          <input inputMode="numeric" className={campo} value={acertos} onChange={(e) => onAcertos(soNumeros(e.target.value))} />
        </label>
      </div>
      <p className="mt-1 text-[11px] text-foreground/50">
        Informe só as questões feitas fora do app. As do Banco, cadernos, listas e simulados já entram sozinhas.
      </p>
    </div>
  );
}
