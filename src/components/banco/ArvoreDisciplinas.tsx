// src/components/banco/ArvoreDisciplinas.tsx
//
// Coluna do meio do filtro: disciplina ▸ assunto ▸ subassunto, com caixas de
// marcar (inclusive "parcial") e a quantidade de questões de cada item.
import { useMemo, useState } from "react";
import { ChevronRight, FolderOpen, Search } from "lucide-react";
import type { NoFiltro } from "@/utils/montarArvoreFiltro";
import { chaveDe, filtrarArvorePorTexto, mapaDeEstados } from "@/utils/filtroBanco";
import { nomeCurto } from "@/utils/nomeCurto";

interface Props {
  arvore: NoFiltro[];
  selecao: Set<string>;
  onAlternar: (partes: string[]) => void;
  /** false = não foi possível buscar as opções no servidor. */
  opcoesCarregadas: boolean;
}

export function ArvoreDisciplinas({ arvore, selecao, onAlternar, opcoesCarregadas }: Props) {
  const [texto, setTexto] = useState("");
  // Disciplinas começam abertas; os outros itens começam fechados.
  // "invertidos" guarda o que a pessoa abriu/fechou na mão.
  const [invertidos, setInvertidos] = useState<Set<string>>(new Set());

  const estados = useMemo(() => mapaDeEstados(arvore, selecao), [arvore, selecao]);
  const visivel = useMemo(() => filtrarArvorePorTexto(arvore, texto), [arvore, texto]);
  const pesquisando = texto.trim() !== "";

  const alternarAberto = (chave: string) =>
    setInvertidos((prev) => {
      const novo = new Set(prev);
      if (novo.has(chave)) novo.delete(chave);
      else novo.add(chave);
      return novo;
    });

  if (arvore.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
        <FolderOpen className="h-8 w-8 text-foreground/40" />
        <p className="text-sm text-foreground/60">
          {opcoesCarregadas
            ? "Ainda não há questões no banco. As disciplinas aparecem aqui assim que você importar."
            : "Não foi possível carregar as disciplinas. Confira a internet e abra a tela de novo."}
        </p>
      </div>
    );
  }

  const linha = (no: NoFiltro, partes: string[]) => {
    const chave = chaveDe(partes);
    const nivel = partes.length;
    const estado = estados.get(chave) ?? "nenhum";
    const temFilhos = no.filhos.length > 0;
    const aberto = pesquisando ? true : (nivel === 1) !== invertidos.has(chave);

    return (
      <div key={chave}>
        <div
          className="flex min-h-[44px] items-center gap-1 rounded-lg pr-2 hover:bg-surface-2"
          style={{ paddingLeft: `${(nivel - 1) * 18 + 4}px` }}
        >
          <button
            type="button"
            onClick={() => alternarAberto(chave)}
            disabled={!temFilhos || pesquisando}
            aria-label={aberto ? "Fechar" : "Abrir"}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-foreground/45 disabled:opacity-0"
          >
            <ChevronRight
              className={[
                "h-4 w-4 transition-transform",
                aberto ? "rotate-90 text-primary" : "",
              ].join(" ")}
            />
          </button>
          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-1">
            <input
              type="checkbox"
              checked={estado === "todos"}
              ref={(el) => {
                if (el) el.indeterminate = estado === "parcial";
              }}
              onChange={() => onAlternar(partes)}
              className="h-4 w-4 shrink-0 accent-[var(--primary)]"
            />
            <span
              className={[
                "truncate text-sm",
                nivel === 1 ? "font-semibold text-foreground" : "text-foreground/75",
              ].join(" ")}
              title={no.nome}
            >
              {nomeCurto(no.nome)}
            </span>
            <span className="ml-auto shrink-0 text-xs text-foreground/45">
              ({no.qtd.toLocaleString("pt-BR")})
            </span>
          </label>
        </div>
        {temFilhos && aberto && no.filhos.map((f) => linha(f, [...partes, f.nome]))}
      </div>
    );
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="shrink-0 border-b border-border bg-surface-2 p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-foreground/40" />
          <input
            type="text"
            placeholder="Pesquisar por nome..."
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            className="w-full rounded-lg border border-border bg-background py-1.5 pl-8 pr-3 text-xs text-foreground outline-none placeholder:text-foreground/40 focus:border-primary"
          />
        </div>
      </div>
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden p-2">
        {visivel.length === 0 ? (
          <p className="py-6 text-center text-xs text-foreground/40">Nada encontrado.</p>
        ) : (
          visivel.map((d) => linha(d, [d.nome]))
        )}
      </div>
    </div>
  );
}
