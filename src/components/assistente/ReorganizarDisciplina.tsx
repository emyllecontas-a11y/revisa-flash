// Conversa em passos para empurrar uma disciplina atrasada. Nada é salvo antes de "Confirmar".
import { useEffect, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";
import { normalizarChave } from "@/lib/cronogramaApelidos";
import { carregarDadosResumo } from "@/services/resumoDoDiaService";
import { aplicarEmpurrao, desfazerEmpurrao, ultimoEmpurrao } from "@/services/empurrarDisciplinaService";
import {
  acharDisciplina,
  disciplinasDoPlano,
  planejarEmpurrao,
  pontosDeRetomada,
  segundaDaData,
  somarDias,
  type Plano,
} from "@/utils/empurrarDisciplina";
import { localDateStr } from "@/utils/date";

export interface PedidoDeReorganizacao {
  disciplina?: string;
  desde?: string;
  desfazer?: boolean;
}

const botao = "rounded-full border border-border px-3 py-1 text-xs font-medium disabled:opacity-50";
const principal = "border-primary bg-primary text-primary-foreground";
const opcao = "w-full rounded-lg border border-border px-3 py-2 text-left text-xs hover:border-primary/40 hover:bg-primary/10";
const curta = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");

function Cartao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4" role="group" aria-label={titulo}>
      <p className="mb-2 text-sm font-semibold">{titulo}</p>
      {children}
    </div>
  );
}

export function ReorganizarDisciplina({ userId, pedido }: { userId: string; pedido: PedidoDeReorganizacao }) {
  const [plano, setPlano] = useState<Plano | null>(null);
  const [disciplina, setDisciplina] = useState<string | null>(null);
  const [desde, setDesde] = useState<{ nome: string; semana: string } | null>(null);
  const [quando, setQuando] = useState<string | null>(null);
  const [situacao, setSituacao] = useState<"livre" | "salvando" | "pronto" | "desfeito">("livre");
  const [erro, setErro] = useState("");
  const [falha, setFalha] = useState<{ detalhe: string; parcial: boolean } | null>(null);

  useEffect(() => {
    if (pedido.desfazer) return;
    let vivo = true;
    carregarDadosResumo(userId)
      .then(({ plano: p }) => {
        if (!vivo) return;
        setPlano(p);
        setDisciplina(pedido.disciplina ? acharDisciplina(pedido.disciplina, p) : null);
      })
      .catch(() => vivo && setErro("Não consegui ler o seu cronograma. Tente de novo."));
    return () => {
      vivo = false;
    };
  }, [userId, pedido]);

  const desfazer = async () => {
    setSituacao("salvando");
    setErro("");
    try {
      const r = await desfazerEmpurrao(userId);
      if (r === "ok") return setSituacao("desfeito");
      setErro(r === "mudou" ? "O cronograma mudou depois. Não desfiz nada." : "Não há reorganização para desfazer.");
    } catch {
      setErro("Não consegui desfazer. Tente de novo.");
    }
    setSituacao("livre");
  };

  if (situacao === "salvando") {
    return (
      <Cartao titulo="Salvando…">
        <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
      </Cartao>
    );
  }
  if (situacao === "desfeito") {
    return (
      <Cartao titulo="Desfeito">
        <p className="text-xs text-foreground/70">O cronograma voltou como estava.</p>
      </Cartao>
    );
  }
  if (falha) {
    return (
      <Cartao titulo="Não consegui reorganizar">
        <p className="text-xs text-foreground/70">
          {falha.parcial ? "Só uma parte foi salva. Desfaça para voltar ao que era." : "Nada foi alterado no seu plano."}
        </p>
        <p className="mt-2 break-words text-[11px] text-destructive">Detalhe: {falha.detalhe}</p>
        {erro && <p className="mt-2 text-xs text-destructive">{erro}</p>}
        {falha.parcial && (
          <button type="button" className={cn(botao, "mt-3")} onClick={() => { setFalha(null); void desfazer(); }}>
            Desfazer
          </button>
        )}
      </Cartao>
    );
  }
  if (situacao === "pronto" || pedido.desfazer) {
    const registro = ultimoEmpurrao(userId);
    return (
      <Cartao titulo={situacao === "pronto" ? "Cronograma reorganizado" : "Desfazer reorganização"}>
        <p className="text-xs text-foreground/70">
          {registro
            ? `${registro.disciplina}, feita em ${new Date(registro.quando).toLocaleDateString("pt-BR")}.`
            : "Não há reorganização para desfazer."}
        </p>
        {erro && <p className="mt-2 text-xs text-destructive">{erro}</p>}
        {registro && (
          <button type="button" className={cn(botao, "mt-3")} onClick={() => void desfazer()}>
            Desfazer
          </button>
        )}
      </Cartao>
    );
  }
  if (!plano) {
    return <Cartao titulo="Lendo o seu cronograma…">{erro && <p className="text-xs text-destructive">{erro}</p>}</Cartao>;
  }

  if (!disciplina) {
    const lista = disciplinasDoPlano(plano);
    return (
      <Cartao titulo={lista.length ? "Qual disciplina está atrasada?" : "Não encontrei disciplinas no seu plano"}>
        <div className="space-y-1.5">
          {lista.map((d) => (
            <button key={d} type="button" className={opcao} onClick={() => setDisciplina(d)}>
              {d}
            </button>
          ))}
        </div>
      </Cartao>
    );
  }

  if (!desde) {
    const dito = normalizarChave(pedido.desde ?? "");
    const todos = pontosDeRetomada(disciplina, plano);
    const citados = dito ? todos.filter((c) => normalizarChave(c.nome).includes(dito)) : [];
    const lista = citados.length ? citados : todos;
    return (
      <Cartao titulo={lista.length ? `${disciplina}: de qual conteúdo você quer retomar?` : `Não encontrei conteúdos atrasados em ${disciplina}`}>
        <div className="max-h-64 space-y-1.5 overflow-y-auto">
          {lista.map((c) => (
            <button key={`${c.semana}-${c.nome}`} type="button" className={opcao} onClick={() => setDesde(c)}>
              <span className="block">{c.nome}</span>
              <span className="block text-[11px] text-foreground/50">semana de {curta(c.semana)}</span>
            </button>
          ))}
        </div>
      </Cartao>
    );
  }

  const estaSemana = segundaDaData(localDateStr());
  if (!quando) {
    return (
      <Cartao titulo="Quando você quer recomeçar?">
        <div className="space-y-1.5">
          <button type="button" className={opcao} onClick={() => setQuando(estaSemana)}>
            Esta semana
          </button>
          <button type="button" className={opcao} onClick={() => setQuando(somarDias(estaSemana, 7))}>
            Próxima semana
          </button>
        </div>
      </Cartao>
    );
  }

  const previa = planejarEmpurrao(disciplina, desde.semana, quando, plano);
  const voltar = () => {
    setQuando(null);
    setDesde(null);
  };
  if ("erro" in previa) {
    return (
      <Cartao titulo="Não dá para reorganizar">
        <p className="text-xs text-foreground/70">{previa.erro}</p>
        <button type="button" className={cn(botao, "mt-3")} onClick={voltar}>
          Voltar
        </button>
      </Cartao>
    );
  }

  const confirmar = async () => {
    setSituacao("salvando");
    const antes = ultimoEmpurrao(userId)?.quando;
    try {
      await aplicarEmpurrao(userId, previa);
      setSituacao("pronto");
    } catch (e) {
      const { name, message } = e as Error;
      // Registro novo = alguma coisa chegou a ser gravada nesta tentativa
      const depois = ultimoEmpurrao(userId)?.quando;
      setFalha({ detalhe: `${name}: ${message}`.slice(0, 300), parcial: !!depois && depois !== antes });
      setSituacao("livre");
    }
  };

  return (
    <Cartao titulo={`${disciplina}: tudo anda ${previa.semanas} ${previa.semanas === 1 ? "semana" : "semanas"}`}>
      <ul className="max-h-64 space-y-1.5 overflow-y-auto">
        {previa.itens.map((i) => (
          <li key={`${i.de}-${i.nome}`} className="rounded-lg bg-background/60 px-3 py-2 text-xs">
            <span className="block">{i.nome}</span>
            <span className="block text-[11px] text-foreground/50">
              semana de {curta(i.de)} → {curta(i.para)}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[11px] text-foreground/60">
        As outras disciplinas não mudam. Atividades antigas pendentes retiradas dos atrasados: {previa.pendentes.length}.
      </p>
      {previa.aviso && <p className="mt-2 text-[11px] text-warning">{previa.aviso}</p>}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <button type="button" className={botao} onClick={voltar}>
          Voltar
        </button>
        <button type="button" className={cn(botao, principal)} onClick={() => void confirmar()}>
          Confirmar
        </button>
      </div>
    </Cartao>
  );
}
