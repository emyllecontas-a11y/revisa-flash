// Reagendar um conteúdo atrasado: botão e painel com datas sugeridas. Só o visual:
// os dados e as ações chegam por props.
import { useState } from "react";
import { CalendarClock, CalendarX, Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";

export interface DataSugerida {
  /** Dia no formato "AAAA-MM-DD". */
  data: string;
  /** Horário já formatado, ex.: "19:00". */
  horario: string;
  /** Fim da atividade no novo horário. */
  fim: string;
  /** Quantas atividades já existem nesse dia. */
  atividadesNoDia: number;
}

const botao = "rounded-full border border-border px-3 py-1 text-xs font-medium disabled:opacity-50";

const paraData = (iso: string) => {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(a, m - 1, d);
};
const diaDaSemana = (iso: string) => {
  const nome = paraData(iso).toLocaleDateString("pt-BR", { weekday: "long" });
  return nome.charAt(0).toUpperCase() + nome.slice(1);
};
const dataCurta = (iso: string) => iso.split("-").reverse().join("/");
const textoAtividades = (n: number) =>
  n === 0 ? "Dia livre" : n === 1 ? "1 atividade" : `${n} atividades`;

interface BotaoProps {
  onClick: () => void;
  aberto?: boolean;
  disabled?: boolean;
  /** id do painel que este botão abre. */
  painelId?: string;
  className?: string;
}

export function BotaoReagendar({
  onClick,
  aberto = false,
  disabled,
  painelId,
  className,
}: BotaoProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-expanded={aberto}
      aria-controls={painelId}
      className={cn(
        botao,
        "inline-flex items-center gap-1",
        aberto && "border-primary/50 bg-primary/10 text-primary",
        className,
      )}
    >
      <CalendarClock className="h-3 w-3" aria-hidden="true" />
      Reagendar
    </button>
  );
}

interface PainelProps {
  /** Datas sugeridas. Lista vazia mostra "não encontrei dia livre". */
  datas: DataSugerida[];
  onConfirmar: (data: DataSugerida) => void;
  onCancelar: () => void;
  salvando?: boolean;
  id?: string;
  className?: string;
}

export function PainelReagendar({
  datas,
  onConfirmar,
  onCancelar,
  salvando = false,
  id,
  className,
}: PainelProps) {
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const selecionada = datas.find((d) => d.data === escolhida) ?? null;

  return (
    <div
      id={id}
      role="group"
      aria-label="Reagendar conteúdo"
      aria-busy={salvando}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !salvando) onCancelar();
      }}
      className={cn("mt-2 rounded-xl border border-border bg-background/60 p-3", className)}
    >
      {datas.length === 0 ? (
        <div className="flex items-start gap-2" role="status">
          <CalendarX className="mt-0.5 h-4 w-4 shrink-0 text-foreground/50" aria-hidden="true" />
          <p className="text-xs text-foreground/70">
            Não encontrei horário livre nos próximos 14 dias.
          </p>
        </div>
      ) : (
        <>
          <p className="mb-2 text-[11px] font-semibold text-foreground/60">Escolha um novo dia</p>
          <div role="radiogroup" aria-label="Datas sugeridas" className="space-y-1.5">
            {datas.map((d) => {
              const marcada = d.data === escolhida;
              return (
                <button
                  key={d.data}
                  type="button"
                  role="radio"
                  aria-checked={marcada}
                  disabled={salvando}
                  onClick={() => setEscolhida(d.data)}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors disabled:opacity-60",
                    marcada
                      ? "border-primary bg-primary/10"
                      : "border-border hover:bg-foreground/5",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "grid h-3.5 w-3.5 shrink-0 place-items-center rounded-full border",
                      marcada ? "border-primary" : "border-foreground/30",
                    )}
                  >
                    {marcada && <span className="h-1.5 w-1.5 rounded-full bg-primary" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium">
                      {diaDaSemana(d.data)}
                    </span>
                    <span className="block truncate text-[11px] text-foreground/50">
                      {dataCurta(d.data)} às {d.horario}
                    </span>
                  </span>
                  <span className="shrink-0 text-[11px] text-foreground/50">
                    {textoAtividades(d.atividadesNoDia)}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}

      <div className="mt-3 flex items-center justify-end gap-2">
        <button type="button" className={botao} disabled={salvando} onClick={onCancelar}>
          {datas.length === 0 ? "Fechar" : "Cancelar"}
        </button>
        {datas.length > 0 && (
          <button
            type="button"
            disabled={!selecionada || salvando}
            onClick={() => selecionada && onConfirmar(selecionada)}
            className={cn(
              botao,
              "inline-flex items-center gap-1 border-primary bg-primary text-primary-foreground",
            )}
          >
            {salvando && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
            {salvando ? "Salvando…" : "Confirmar"}
          </button>
        )}
      </div>
    </div>
  );
}
