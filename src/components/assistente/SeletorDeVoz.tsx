// Escolha da voz e da velocidade da resposta falada. As vozes são as do Chrome e do Windows.
import { useEffect, useState } from "react";

import {
  VELOCIDADES,
  escolherVelocidade,
  escolherVoz,
  falar,
  preferenciaDeVoz,
  vozesEmPortugues,
} from "@/lib/falar";

const campo = "min-w-0 rounded-md border border-border bg-background px-2 py-1 text-xs";

export function SeletorDeVoz() {
  const [aberto, setAberto] = useState(false);
  const [vozes, setVozes] = useState<SpeechSynthesisVoice[]>([]);
  const [preferida, setPreferida] = useState(preferenciaDeVoz);

  useEffect(() => {
    const sintese = window.speechSynthesis;
    if (!sintese) return;
    // No Chrome a lista de vozes chega depois
    const atualizar = () => setVozes(vozesEmPortugues(sintese.getVoices()));
    atualizar();
    sintese.addEventListener("voiceschanged", atualizar);
    return () => sintese.removeEventListener("voiceschanged", atualizar);
  }, []);

  if (!window.speechSynthesis) return null;

  return (
    <div className="mt-2">
      <button
        type="button"
        aria-expanded={aberto}
        onClick={() => setAberto(!aberto)}
        className="text-xs text-foreground/55 hover:text-foreground"
      >
        Voz do assistente
      </button>
      {aberto && (
        <div className="mt-2 space-y-2">
          <label className="flex items-center gap-2 text-xs text-foreground/60">
            Voz
            <select
              className={`${campo} flex-1`}
              value={vozes.some((v) => v.name === preferida.voz) ? preferida.voz : ""}
              onChange={(e) => {
                escolherVoz(e.target.value);
                setPreferida({ ...preferida, voz: e.target.value });
              }}
            >
              <option value="">Padrão</option>
              {vozes.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name} ({v.lang}){v.localService ? "" : " - online"}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-xs text-foreground/60">
            Velocidade
            <select
              className={campo}
              value={preferida.velocidade}
              onChange={(e) => {
                const velocidade = Number(e.target.value);
                escolherVelocidade(velocidade);
                setPreferida({ ...preferida, velocidade });
              }}
            >
              {VELOCIDADES.map((v) => (
                <option key={v.valor} value={v.valor}>
                  {v.nome}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="ml-auto rounded-full border border-border px-3 py-1 font-medium"
              onClick={() => falar("Oi! É assim que eu vou falar com você.")}
            >
              Ouvir
            </button>
          </label>
          <p className="text-[11px] text-foreground/45">Vozes "online" enviam o texto falado para quem as fornece.</p>
        </div>
      )}
    </div>
  );
}
