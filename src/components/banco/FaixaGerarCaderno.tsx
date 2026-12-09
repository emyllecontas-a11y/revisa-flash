// src/components/banco/FaixaGerarCaderno.tsx
//
// Faixa de baixo do filtro: nome do caderno, pasta, "Em série" e "Gerar caderno".
// A confirmação de caderno menor fica dentro da própria faixa, porque a janela
// de confirmação padrão do app abriria ATRÁS do filtro.
import { useEffect, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { useToast } from "@/hooks/useToast";
import { buscarIdsSorteadosBanco, type FiltrosBancoV2 } from "@/services/bancoQuestoesRemoto";
import type { PastaCaderno } from "@/services/cadernoService";
import {
  nomeBase,
  registrarNaSerie,
  reiniciarSerie,
  sortearParaCaderno,
  sugerirNome,
  type SerieCaderno,
} from "@/utils/serieCaderno";

export interface GeracaoDeCaderno {
  pastas: PastaCaderno[];
  nomesExistentes: string[];
  serie: SerieCaderno;
  onMudarSerie: (serie: SerieCaderno) => void;
  onCriar: (
    nome: string,
    pastaId: string,
    ids: string[],
  ) => Promise<{ success: boolean; error?: string }>;
}

interface Props extends GeracaoDeCaderno {
  filtros: FiltrosBancoV2;
  selecao: string[];
  /** Quantidade do painel já ajustada ao total; null = não dá para gerar. */
  quantidade: number | null;
  ocupado: boolean;
  setOcupado: (v: boolean) => void;
  /** Chamado depois de criar. emSerie = o filtro deve continuar aberto. */
  onGerado: (emSerie: boolean) => void;
}

export function FaixaGerarCaderno({
  pastas,
  nomesExistentes,
  serie,
  onMudarSerie,
  onCriar,
  filtros,
  selecao,
  quantidade,
  ocupado,
  setOcupado,
  onGerado,
}: Props) {
  const toast = useToast();
  const [nomeDigitado, setNomeDigitado] = useState<string | null>(null);
  const [gerando, setGerando] = useState(false);
  const [parcial, setParcial] = useState<string[] | null>(null);

  const base = nomeBase(selecao);
  const nome = nomeDigitado ?? sugerirNome(base, serie, nomesExistentes);
  const pastaId = pastas.some((p) => p.id === serie.pastaId) ? serie.pastaId : "sem-pasta";

  // Mudou o filtro ou a quantidade: o sorteio que esperava confirmação não vale mais.
  useEffect(() => setParcial(null), [filtros, quantidade]);

  const criar = async (ids: string[]) => {
    const res = await onCriar(nome, pastaId, ids);
    if (!res.success) {
      toast.error("Não foi possível criar o caderno", { description: res.error });
      return;
    }
    toast.success(`"${nome.trim()}" criado com ${ids.length} questão(ões).`);
    setParcial(null);
    setNomeDigitado(null);
    if (serie.ativa) onMudarSerie(registrarNaSerie(serie, { base, nome, ids }));
    onGerado(serie.ativa);
  };

  const executar = async (tarefa: () => Promise<void>) => {
    if (ocupado) return;
    setGerando(true);
    setOcupado(true);
    try {
      await tarefa();
    } finally {
      setGerando(false);
      setOcupado(false);
    }
  };

  const gerar = () =>
    executar(async () => {
      if (quantidade === null || !nome.trim()) return;
      setParcial(null);
      const sorteio = await sortearParaCaderno(
        buscarIdsSorteadosBanco,
        filtros,
        quantidade,
        serie.ativa ? serie.usados : [],
      );
      if (sorteio.tipo === "erro") {
        toast.error("Não foi possível sortear as questões", { description: sorteio.mensagem });
      } else if (sorteio.tipo === "esgotado") {
        toast.error("Não há mais questões novas neste filtro.", {
          description: serie.usados.length > 0 ? 'Use "Reiniciar série" para repetir.' : undefined,
        });
      } else if (sorteio.tipo === "parcial") {
        setParcial(sorteio.ids);
      } else {
        await criar(sorteio.ids);
      }
    });

  const campo =
    "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary disabled:opacity-50";

  return (
    <div className="shrink-0 border-t border-border bg-surface-2 p-3 md:px-6">
      <div className="grid grid-cols-2 items-center gap-2 md:flex">
        <input
          type="text"
          aria-label="Nome do caderno"
          placeholder="Nome do caderno"
          value={nome}
          onChange={(e) => setNomeDigitado(e.target.value)}
          disabled={ocupado}
          className={`${campo} col-span-2 md:flex-1`}
        />
        <select
          aria-label="Pasta"
          value={pastaId}
          onChange={(e) => onMudarSerie({ ...serie, pastaId: e.target.value })}
          disabled={ocupado}
          className={`${campo} col-span-2 md:w-48`}
        >
          <option value="sem-pasta">Sem pasta</option>
          {pastas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <label className="flex cursor-pointer items-center gap-2 px-1 text-sm font-medium text-foreground/80">
          <input
            type="checkbox"
            checked={serie.ativa}
            disabled={ocupado}
            onChange={(e) => {
              setParcial(null);
              setNomeDigitado(null);
              const marcada = { ...serie, ativa: e.target.checked };
              onMudarSerie(e.target.checked ? marcada : reiniciarSerie(marcada));
            }}
            className="h-4 w-4 accent-[var(--primary)]"
          />
          Em série
        </label>
        <button
          type="button"
          onClick={gerar}
          disabled={ocupado || quantidade === null || !nome.trim()}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {gerando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          Gerar caderno
        </button>
      </div>

      {serie.ativa && serie.gerados > 0 && (
        <p className="mt-2 text-xs text-foreground/60">
          Série: {serie.gerados} caderno(s), {serie.usados.length} questões já usadas.{" "}
          <button
            type="button"
            disabled={ocupado}
            onClick={() => {
              setParcial(null);
              setNomeDigitado(null);
              onMudarSerie(reiniciarSerie(serie));
            }}
            className="text-primary underline disabled:opacity-50"
          >
            Reiniciar série
          </button>
        </p>
      )}

      {parcial && (
        <div
          role="alert"
          // No celular a faixa fica abaixo da tela: rola até o aviso.
          ref={(el) => el?.scrollIntoView({ block: "nearest" })}
          className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 p-2.5 text-xs text-foreground/80"
        >
          <span className="basis-full md:flex-1 md:basis-0">
            Não há mais questões novas neste filtro. Este caderno terá apenas {parcial.length}{" "}
            questões. Criar assim mesmo?
          </span>
          <button
            type="button"
            disabled={ocupado}
            onClick={() => setParcial(null)}
            className="rounded-full border border-border bg-background px-3 py-1.5 font-medium disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={ocupado || !nome.trim()}
            onClick={() => executar(() => criar(parcial))}
            className="rounded-full bg-primary px-3 py-1.5 font-semibold text-primary-foreground disabled:opacity-50"
          >
            Criar assim mesmo
          </button>
        </div>
      )}
    </div>
  );
}
