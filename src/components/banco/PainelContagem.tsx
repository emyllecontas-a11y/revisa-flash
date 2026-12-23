// src/components/banco/PainelContagem.tsx
//
// Painel da direita do filtro (no celular fica embaixo, sempre visível):
// filtros ativos (chips com ×), quantidade encontrada, "Quantidade" e "Praticar".
import { Loader2, Play, X } from "lucide-react";
import { quantidadeValida } from "@/utils/filtroBanco";

export interface ChipFiltro {
  id: string;
  texto: string;
  onRemover: () => void;
}

interface Props {
  chips: ChipFiltro[];
  /** null = a primeira contagem ainda não chegou. */
  total: number | null;
  ocultas: number;
  carregando: boolean;
  erro: string | null;
  onTentarDeNovo: () => void;
  quantidade: string;
  setQuantidade: (v: string) => void;
  onLimpar: () => void;
  onAplicar: () => void;
  onPraticar: () => void;
  praticando: boolean;
  /** Trava os botões enquanto um caderno está sendo gerado. */
  bloqueado?: boolean;
}

export function PainelContagem({
  chips,
  total,
  ocultas,
  carregando,
  erro,
  onTentarDeNovo,
  quantidade,
  setQuantidade,
  onLimpar,
  onAplicar,
  onPraticar,
  praticando,
  bloqueado = false,
}: Props) {
  const totalNum = total ?? 0;
  const pedida = parseInt(quantidade, 10);
  const efetiva = quantidadeValida(quantidade, totalNum);
  const passouDoTotal = total !== null && total > 0 && Number.isFinite(pedida) && pedida > totalNum;
  const podePraticar = !erro && efetiva !== null && !praticando && !bloqueado;

  return (
    <div className="flex shrink-0 flex-col gap-3 border-t border-border bg-surface-2 p-3 md:w-72 md:overflow-y-auto md:border-l md:border-t-0 md:p-4">
      {/* Filtros ativos */}
      <div className="min-h-0">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-[10px] font-medium uppercase tracking-wider text-foreground/45">
            Filtros ativos: {chips.length}
          </span>
          {chips.length > 0 && (
            <button
              type="button"
              onClick={onLimpar}
              className="text-[11px] text-foreground/55 hover:text-foreground"
            >
              Limpar
            </button>
          )}
        </div>
        {chips.length === 0 ? (
          <p className="text-xs text-foreground/45">Nenhum: todas as questões.</p>
        ) : (
          <div className="flex gap-1.5 overflow-x-auto pb-1 md:max-h-48 md:flex-wrap md:overflow-y-auto md:overflow-x-visible">
            {chips.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={c.onRemover}
                title="Remover"
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-background px-2.5 py-1 text-xs text-foreground/75 hover:border-primary"
              >
                <X className="h-3 w-3" />
                <span className="max-w-[200px] truncate md:max-w-[220px]">{c.texto}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Quantidade encontrada */}
      <div aria-live="polite">
        {erro ? (
          <p className="text-xs text-accent">
            Não foi possível contar as questões.{" "}
            <button type="button" onClick={onTentarDeNovo} className="underline">
              Tentar de novo
            </button>
          </p>
        ) : (
          <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <span>
              {total === null
                ? "Contando..."
                : `${totalNum.toLocaleString("pt-BR")} ${totalNum === 1 ? "questão encontrada" : "questões encontradas"}`}
            </span>
            {carregando && <Loader2 className="h-3.5 w-3.5 animate-spin text-foreground/40" />}
          </p>
        )}
        {ocultas > 0 && !erro && (
          <p className="text-[11px] text-foreground/45">
            {ocultas.toLocaleString("pt-BR")} ocultas (já feitas)
          </p>
        )}
      </div>

      {/* Quantidade + botões */}
      <div className="flex flex-wrap items-center gap-2 md:flex-col md:items-stretch">
        <label className="flex items-center gap-2 text-xs text-foreground/70">
          <span className="font-medium">Quantidade:</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={totalNum || undefined}
            value={quantidade}
            onChange={(e) => setQuantidade(e.target.value)}
            onBlur={() => {
              if (efetiva !== null) setQuantidade(String(efetiva));
            }}
            className="w-20 rounded-lg border border-border bg-background px-2 py-1.5 text-sm text-foreground outline-none focus:border-primary"
          />
        </label>
        {passouDoTotal && (
          <p className="text-[11px] text-foreground/55">
            Só há {totalNum.toLocaleString("pt-BR")}: vamos usar esse total.
          </p>
        )}
        <div className="ml-auto flex items-center gap-2 md:ml-0 md:flex-col md:items-stretch">
          <button
            type="button"
            onClick={onPraticar}
            disabled={!podePraticar}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {praticando ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4" />
            )}
            Praticar
          </button>
          <button
            type="button"
            onClick={onAplicar}
            disabled={praticando || bloqueado}
            className="rounded-full border border-border bg-background px-4 py-2 text-xs font-medium text-foreground/75 hover:bg-surface disabled:opacity-50"
          >
            Só aplicar o filtro
          </button>
        </div>
      </div>
    </div>
  );
}
