// src/components/banco/ListaOpcoes.tsx
//
// Lista com caixas de marcar e contagem. Usada nas colunas Banca e Ano.
// Opção marcada que ficou sem questões continua na lista, com (0).
import { Loader2 } from "lucide-react";

export interface OpcaoLista {
  valor: string;
  rotulo: string;
  /** undefined = a contagem ainda não chegou. */
  qtd?: number;
}

interface Props {
  opcoes: OpcaoLista[];
  marcadas: string[];
  onAlternar: (valor: string) => void;
  vazio: string;
  carregando: boolean;
}

export function ListaOpcoes({ opcoes, marcadas, onAlternar, vazio, carregando }: Props) {
  if (opcoes.length === 0) {
    return <p className="p-6 text-center text-sm text-foreground/50">{vazio}</p>;
  }
  return (
    <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden p-2">
      {carregando && (
        <div className="flex items-center gap-1.5 px-2 pb-1 text-[11px] text-foreground/45">
          <Loader2 className="h-3 w-3 animate-spin" /> atualizando as quantidades...
        </div>
      )}
      {opcoes.map((o) => {
        const marcada = marcadas.includes(o.valor);
        const zero = o.qtd === 0;
        return (
          <label
            key={o.valor}
            className={[
              "flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg px-3 py-1 hover:bg-surface-2",
              zero && !marcada ? "opacity-50" : "",
            ].join(" ")}
          >
            <input
              type="checkbox"
              checked={marcada}
              onChange={() => onAlternar(o.valor)}
              className="h-4 w-4 shrink-0 accent-[var(--primary)]"
            />
            <span className="truncate text-sm text-foreground/80" title={o.rotulo}>
              {o.rotulo}
            </span>
            {o.qtd !== undefined && (
              <span className="ml-auto shrink-0 text-xs text-foreground/45">
                ({o.qtd.toLocaleString("pt-BR")})
              </span>
            )}
          </label>
        );
      })}
    </div>
  );
}
