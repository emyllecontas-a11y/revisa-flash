// src/components/banco/FiltroBanco.tsx
//
// Filtro novo do Banco de Questões (estilo Tec Concursos):
// colunas Disciplina / Banca / Ano + painel com a contagem, quantidade e "Praticar".
// Trabalha num RASCUNHO: só vale para a tela principal quando a pessoa clica em
// "Praticar" ou "Só aplicar o filtro".
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import type { NoFiltro } from "@/utils/montarArvoreFiltro";
import type { FiltrosBancoV2 } from "@/services/bancoQuestoesRemoto";
import {
  alternarItem,
  alternarNaLista,
  caminhosDaSelecao,
  partesDe,
  quantidadeValida,
  type EscolhasFiltro,
} from "@/utils/filtroBanco";
import { nomeCurto } from "@/utils/nomeCurto";
import { ArvoreDisciplinas } from "@/components/banco/ArvoreDisciplinas";
import { ListaOpcoes, type OpcaoLista } from "@/components/banco/ListaOpcoes";
import { PainelContagem, type ChipFiltro } from "@/components/banco/PainelContagem";
import { useContagemBanco } from "@/components/banco/useContagemBanco";
import { FaixaGerarCaderno, type GeracaoDeCaderno } from "@/components/banco/FaixaGerarCaderno";

type Aba = "disciplina" | "banca" | "ano";

interface Props {
  arvore: NoFiltro[];
  opcoesCarregadas: boolean;
  bancasDisponiveis: string[];
  anosDisponiveis: number[];
  /** O que já está valendo na tela principal. */
  inicial: EscolhasFiltro;
  /** Busca, tipo e "Ocultar já feitas" da tela principal: entram na contagem. */
  contexto: Pick<FiltrosBancoV2, "tipo" | "busca" | "excluirIds">;
  onAplicar: (escolhas: EscolhasFiltro) => void;
  /** Devolve true se a prática abriu (então o filtro fecha); false mantém aberto. */
  onPraticar: (escolhas: EscolhasFiltro, quantidade: number) => Promise<boolean>;
  onClose: () => void;
  /** Dados e ações do "Gerar caderno" (faixa de baixo). */
  geracao: GeracaoDeCaderno;
}

export function FiltroBanco({
  arvore,
  opcoesCarregadas,
  bancasDisponiveis,
  anosDisponiveis,
  inicial,
  contexto,
  onAplicar,
  onPraticar,
  onClose,
  geracao,
}: Props) {
  const [aba, setAba] = useState<Aba>("disciplina");
  const [selecao, setSelecao] = useState<Set<string>>(() => new Set(inicial.selecao));
  const [bancas, setBancas] = useState<string[]>(inicial.bancas);
  const [anos, setAnos] = useState<string[]>(inicial.anos);
  const [quantidade, setQuantidade] = useState("20");
  const [tentarDeNovo, setTentarDeNovo] = useState(0);
  const [praticando, setPraticando] = useState(false);
  const [gerando, setGerando] = useState(false);

  const montado = useRef(true);
  useEffect(
    () => () => {
      montado.current = false;
    },
    [],
  );

  // Esc fecha
  useEffect(() => {
    const aoApertar = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !praticando && !gerando) onClose();
    };
    window.addEventListener("keydown", aoApertar);
    return () => window.removeEventListener("keydown", aoApertar);
  }, [onClose, praticando, gerando]);

  const escolhas = useMemo<EscolhasFiltro>(
    () => ({ selecao: Array.from(selecao), bancas, anos }),
    [selecao, bancas, anos],
  );

  const filtrosV2 = useMemo<FiltrosBancoV2>(
    () => ({
      caminhos: caminhosDaSelecao(selecao, arvore),
      bancas,
      anos,
      tipo: contexto.tipo,
      busca: contexto.busca,
      excluirIds: contexto.excluirIds,
    }),
    [selecao, arvore, bancas, anos, contexto.tipo, contexto.busca, contexto.excluirIds],
  );

  const { contagem, carregando, erro } = useContagemBanco(filtrosV2, tentarDeNovo);
  const total = contagem ? contagem.total : null;
  const ocultas = contagem ? Math.max(0, contagem.totalBase - contagem.total) : 0;

  // Banca e Ano: todas as opções do banco, com a contagem de agora.
  // Opção marcada que sumiu da contagem aparece com (0).
  const opcoesBanca = useMemo<OpcaoLista[]>(() => {
    const mapa = new Map((contagem?.porBanca ?? []).map((b) => [b.banca, b.qtd]));
    const todas = Array.from(new Set([...bancasDisponiveis, ...bancas]));
    return todas.map((b) => ({
      valor: b,
      rotulo: b,
      qtd: contagem ? (mapa.get(b) ?? 0) : undefined,
    }));
  }, [bancasDisponiveis, bancas, contagem]);

  const opcoesAno = useMemo<OpcaoLista[]>(() => {
    const mapa = new Map((contagem?.porAno ?? []).map((a) => [String(a.ano), a.qtd]));
    const todos = Array.from(new Set([...anosDisponiveis.map(String), ...anos]));
    return todos.map((a) => ({
      valor: a,
      rotulo: a,
      qtd: contagem ? (mapa.get(a) ?? 0) : undefined,
    }));
  }, [anosDisponiveis, anos, contagem]);

  const chips = useMemo<ChipFiltro[]>(() => {
    const lista: ChipFiltro[] = [];
    for (const chave of selecao) {
      lista.push({
        id: `t:${chave}`,
        texto: partesDe(chave).map(nomeCurto).join(" › "),
        onRemover: () => setSelecao((s) => alternarItem(arvore, s, partesDe(chave))),
      });
    }
    for (const b of bancas) {
      lista.push({
        id: `b:${b}`,
        texto: `Banca: ${b.trim()}`,
        onRemover: () => setBancas((l) => alternarNaLista(l, b)),
      });
    }
    for (const a of anos) {
      lista.push({
        id: `a:${a}`,
        texto: `Ano: ${a}`,
        onRemover: () => setAnos((l) => alternarNaLista(l, a)),
      });
    }
    return lista;
  }, [selecao, bancas, anos, arvore]);

  const limparTudo = () => {
    setSelecao(new Set());
    setBancas([]);
    setAnos([]);
  };

  const aplicar = () => {
    onAplicar(escolhas);
    onClose();
  };

  const praticar = async () => {
    const n = quantidadeValida(quantidade, total ?? 0);
    if (n === null || praticando || gerando) return;
    setPraticando(true);
    try {
      const abriu = await onPraticar(escolhas, n);
      if (abriu) onClose();
    } finally {
      if (montado.current) setPraticando(false);
    }
  };

  const abas: { id: Aba; nome: string; n: number }[] = [
    { id: "disciplina", nome: "Disciplina", n: selecao.size },
    { id: "banca", nome: "Banca", n: bancas.length },
    { id: "ano", nome: "Ano", n: anos.length },
  ];

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-background/80 p-2 backdrop-blur-sm md:p-4">
      <div className="flex h-[94dvh] w-full max-w-5xl flex-col overflow-y-auto rounded-2xl border border-border bg-surface shadow-elevated md:h-[640px] md:max-h-[90dvh] md:overflow-hidden">
        {/* Cabeçalho */}
        <div className="flex shrink-0 items-center justify-between border-b border-border bg-surface-2 px-4 py-3 md:px-6 md:py-4">
          <div>
            <h3 className="font-display text-lg font-bold">Filtrar questões</h3>
            <p className="hidden text-xs text-foreground/60 md:block">
              Marque quantos tópicos, bancas e anos quiser.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={praticando || gerando}
            aria-label="Fechar"
            className="text-foreground/50 hover:text-foreground disabled:opacity-40"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Corpo: abas | lista | painel (empilhados no celular) */}
        <div
          className={`flex shrink-0 flex-col md:min-h-0 md:flex-1 md:flex-row ${gerando ? "pointer-events-none" : ""}`}
        >
          <div className="flex shrink-0 border-b border-border bg-background md:w-40 md:flex-col md:border-b-0 md:border-r">
            {abas.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => setAba(a.id)}
                className={[
                  "flex min-h-[44px] flex-1 items-center justify-center gap-1.5 px-3 text-sm font-medium transition-colors md:flex-none md:justify-between md:px-4",
                  aba === a.id
                    ? "bg-primary/10 text-primary"
                    : "text-foreground/65 hover:bg-surface-2",
                ].join(" ")}
              >
                {a.nome}
                {a.n > 0 && (
                  <span className="rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
                    {a.n}
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="flex h-64 min-w-0 flex-col bg-background md:h-auto md:min-h-0 md:flex-1">
            {aba === "disciplina" && (
              <ArvoreDisciplinas
                arvore={arvore}
                selecao={selecao}
                opcoesCarregadas={opcoesCarregadas}
                onAlternar={(partes) => setSelecao((s) => alternarItem(arvore, s, partes))}
              />
            )}
            {aba === "banca" && (
              <ListaOpcoes
                opcoes={opcoesBanca}
                marcadas={bancas}
                onAlternar={(v) => setBancas((l) => alternarNaLista(l, v))}
                vazio="Ainda não há bancas no banco."
                carregando={carregando}
              />
            )}
            {aba === "ano" && (
              <ListaOpcoes
                opcoes={opcoesAno}
                marcadas={anos}
                onAlternar={(v) => setAnos((l) => alternarNaLista(l, v))}
                vazio="Ainda não há anos no banco."
                carregando={carregando}
              />
            )}
          </div>

          <PainelContagem
            chips={chips}
            total={total}
            ocultas={ocultas}
            carregando={carregando}
            erro={erro}
            onTentarDeNovo={() => setTentarDeNovo((n) => n + 1)}
            quantidade={quantidade}
            setQuantidade={setQuantidade}
            onLimpar={limparTudo}
            onAplicar={aplicar}
            onPraticar={praticar}
            praticando={praticando}
            bloqueado={gerando}
          />
        </div>

        <FaixaGerarCaderno
          {...geracao}
          filtros={filtrosV2}
          selecao={escolhas.selecao}
          quantidade={erro || carregando ? null : quantidadeValida(quantidade, total ?? 0)}
          ocupado={gerando || praticando}
          setOcupado={setGerando}
          onBlocoAdicionado={() => setSelecao(new Set())}
          onGerado={(emSerie) => {
            // Em série: o filtro continua preenchido, aqui e na tela principal.
            if (emSerie) onAplicar(escolhas);
            else onClose();
          }}
        />
      </div>
    </div>,
    document.body,
  );
}
