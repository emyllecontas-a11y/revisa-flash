import { useQuestaoNaTela } from '@/services/assistente/questaoNaTela';
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { QuestaoComCaneta } from "@/components/QuadroCaneta";
import { salvarTentativaAvulsa, type QuestaoBanco, buscarComentarioSobDemanda } from "@/services/bancoQuestoesService";
import { getAnotacoesDeQuestoes, criarAnotacao, removerAnotacao, trocarCorAnotacao } from "@/services/anotacaoQuestaoService";
import type { AnotacaoQuestao, CampoAlvo, CorGrifo, RectGrifo } from "@/lib/anotacoes-types";
import { EnviarErrosModal, type QuestaoErrada } from "@/components/EnviarErrosModal";
import { useToast } from "@/hooks/useToast";
import { AvisoSemInternet } from "@/components/AvisoSemInternet";
import type { EstadoPlayerBanco } from "@/lib/sessaoPersistida";
import { Loader2, Play, CheckCircle2, XCircle, ChevronLeft, ArrowLeft, ArrowRight, X, Send, Clock, Shuffle, Grid } from "lucide-react";

interface Props {
  userId: string;
  questoes: QuestaoBanco[];
  startIndex?: number;
  resumoFiltro?: string;
  onSair: () => void;
  /** Estado guardado de uma sessão em andamento (volta exatamente de onde parou). */
  estadoInicial?: EstadoPlayerBanco | null;
  /** Chamado a cada mudança relevante, para o pai guardar no aparelho. */
  onEstadoChange?: (estado: EstadoPlayerBanco) => void;
}

function formatarTempo(segundos: number): string {
  const mins = Math.floor(segundos / 60);
  const secs = segundos % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

// getCorreta FORA do componente — evita TDZ e recriação a cada render
function getCorreta(q: QuestaoBanco): string | null {
  if (q.tipo_questao === 'multipla_escolha') return q.gabarito_letra?.toUpperCase() || null;
  return q.gabarito_ce ? 'C' : 'E';
}

export function BancoPlayerInline({ userId, questoes, startIndex = 0, resumoFiltro, onSair, estadoInicial, onEstadoChange }: Props) {
  // ===== 1. useState =====
  const toast = useToast();
  // Estado guardado (se houver) só vale se ainda combina com as questões recebidas.
  const ini = estadoInicial && estadoInicial.idx < questoes.length ? estadoInicial : null;
  const [idx, setIdx] = useState(ini ? ini.idx : startIndex);
  const [selecionada, setSelecionada] = useState<string | null>(ini?.selecionada ?? null);
  const [respostasConfirmadas, setRespostasConfirmadas] = useState<Record<string, string>>(ini?.respostas ?? {});
  const [salvando, setSalvando] = useState(false);
  const [acertos, setAcertos] = useState(ini?.acertos ?? 0);
  const [erros, setErros] = useState(ini?.erros ?? 0);
  const [questoesErradas, setQuestoesErradas] = useState<{ q: QuestaoBanco, suaResposta: string, respostaCorreta: string }[]>(() => {
    if (!ini) return [];
    const porId = new Map(questoes.map(q => [String(q.id), q]));
    return ini.erradas
      .map(e => ({ q: porId.get(String(e.id)), suaResposta: e.suaResposta, respostaCorreta: e.respostaCorreta }))
      .filter((e): e is { q: QuestaoBanco, suaResposta: string, respostaCorreta: string } => !!e.q);
  });
  const [tempoQuestao, setTempoQuestao] = useState(ini?.tempoQuestao ?? 0);
  const [eliminadas, setEliminadas] = useState<Record<number, string[]>>(ini?.eliminadas ?? {});
  const [anotacoes, setAnotacoes] = useState<Map<string, AnotacaoQuestao[]>>(new Map());
  const [modalEnviar, setModalEnviar] = useState(false);
  const [vistas, setVistas] = useState<Set<number>>(() => new Set(ini?.vistas ?? []));

  // ===== 2. useRef =====
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ===== 3. Variáveis derivadas SIMPLES (sem hooks) — ANTES de useMemo/useCallback/useEffect =====
  const total = questoes.length;
  const questaoAtual = idx < total ? questoes[idx] : undefined;
  const respondida = questaoAtual ? !!respostasConfirmadas[questaoAtual.id] : false;
  const respondidas = Object.keys(respostasConfirmadas).length;
  const correta = questaoAtual ? getCorreta(questaoAtual) : null;
  const eliminadasAtuais = eliminadas[idx] || [];
  const respostaConfirmada = questaoAtual ? respostasConfirmadas[questaoAtual.id] : null;
  const selecionadaAtual = respostaConfirmada || selecionada;
  useQuestaoNaTela(respondida ? questaoAtual : null, respostaConfirmada);

  // ===== 4. useMemo =====
  const alternativasView = useMemo(() => {
    if (!questaoAtual) return [];
    if (questaoAtual.tipo_questao === 'certo_errado') {
      return [{ letra: 'C', texto: 'Certo' }, { letra: 'E', texto: 'Errado' }];
    }
    return (questaoAtual.alternativas || []).map(a => ({
      letra: a.letra.toUpperCase(),
      texto: a.texto,
      sublinhados: (a as any).sublinhados,
      negritos: (a as any).negritos,
      italicos: (a as any).italicos
    }));
  }, [questaoAtual]);

  const errosFormatados = useMemo<QuestaoErrada[]>(() => {
    return questoesErradas.map((item, index) => {
      const q = item.q;
      const altFormatadas = q.tipo_questao === 'multipla_escolha' ? (q.alternativas || []).map(a => ({
        letra: a.letra,
        texto: a.texto,
        correta: a.letra.toUpperCase() === item.respostaCorreta.toUpperCase(),
        sublinhados: null,
        negritos: null,
        italicos: null
      })) : undefined;

      return {
        numero: index + 1,
        enunciado: q.enunciado,
        suaResposta: item.suaResposta,
        respostaCorreta: item.respostaCorreta,
        tipo: q.tipo_questao,
        questao_origem_id: q.id,
        alternativas: altFormatadas,
        gabarito_ce: q.gabarito_ce ?? undefined,
        imagem_url: q.imagem_url,
        comentario_geral: q.comentario,
      };
    });
  }, [questoesErradas]);

  // ===== 5. useCallback =====
  const handleResponder = useCallback(async () => {
    if (!selecionada || respondida || !questaoAtual) return;

    setRespostasConfirmadas(prev => ({ ...prev, [questaoAtual.id]: selecionada }));

    const corretaLocal = getCorreta(questaoAtual);
    const acertou = selecionada.toUpperCase() === (corretaLocal || '');

    if (acertou) setAcertos(prev => prev + 1);
    else {
      setErros(prev => prev + 1);
      setQuestoesErradas(prev => [...prev, { q: questaoAtual, suaResposta: selecionada.toUpperCase(), respostaCorreta: corretaLocal || '' }]);
    }

    setSalvando(true);
    await salvarTentativaAvulsa(userId, questaoAtual.id, selecionada, acertou, tempoQuestao);
    setSalvando(false);
  }, [selecionada, respondida, questaoAtual, userId, tempoQuestao]);

  const avancar = useCallback(() => {
    setIdx(prev => (prev === total - 1 ? 0 : prev + 1));
    setSelecionada(null);
    setTempoQuestao(0);
  }, [total]);

  const voltar = useCallback(() => {
    setIdx(prev => (prev > 0 ? prev - 1 : 0));
    setSelecionada(null);
    setTempoQuestao(0);
  }, []);

  const proximaAleatoria = useCallback(() => {
    const naoVistas = Array.from({ length: total }, (_, i) => i).filter(i => !vistas.has(i));
    if (naoVistas.length === 0) {
      setVistas(new Set());
      setIdx(Math.floor(Math.random() * total));
    } else {
      setIdx(naoVistas[Math.floor(Math.random() * naoVistas.length)]);
    }
    setSelecionada(null);
    setTempoQuestao(0);
  }, [total, vistas]);

  const toggleEliminada = useCallback((letra: string) => {
    if (respondida) return;
    setEliminadas(prev => {
      const atual = prev[idx] || [];
      const nova = atual.includes(letra) ? atual.filter(l => l !== letra) : [...atual, letra];
      return { ...prev, [idx]: nova };
    });
    if (selecionada === letra) setSelecionada(null);
  }, [respondida, idx, selecionada]);

  const handleGrifar = useCallback(async (questaoId: string, campo: CampoAlvo, cor: CorGrifo, texto: string, rects: RectGrifo[]) => {
    const nova = await criarAnotacao(userId, 'banco' as any, questaoId, campo, cor, texto, rects);
    if (!nova) return;
    setAnotacoes(prev => {
      const next = new Map(prev);
      const atual = next.get(questaoId) ?? [];
      next.set(questaoId, [...atual, nova]);
      return next;
    });
  }, [userId]);

  const handleRemoverGrifo = useCallback(async (anotacaoId: string) => {
    const ok = await removerAnotacao(anotacaoId);
    if (!ok) return;
    setAnotacoes(prev => {
      const next = new Map(prev);
      for (const [qid, lista] of next.entries()) {
        const filtrados = lista.filter(a => a.id !== anotacaoId);
        if (filtrados.length !== lista.length) next.set(qid, filtrados);
      }
      return next;
    });
  }, []);

  const handleTrocarCorGrifo = useCallback(async (anotacaoId: string, cor: CorGrifo) => {
    const ok = await trocarCorAnotacao(anotacaoId, cor);
    if (!ok) return;
    setAnotacoes(prev => {
      const next = new Map(prev);
      for (const [qid, lista] of next.entries()) {
        next.set(qid, lista.map(a => a.id === anotacaoId ? { ...a, cor } : a));
      }
      return next;
    });
  }, []);

  // ===== 6. useEffect =====
  // Guarda onde a pessoa está (questão, respostas, eliminadas...) a cada mudança.
  // O tempo da questão muda todo segundo, então vai por ref e só é gravado junto
  // com as outras mudanças (e ao esconder a aba / cair a internet).
  const tempoRef = useRef(tempoQuestao);
  tempoRef.current = tempoQuestao;
  const onEstadoRef = useRef(onEstadoChange);
  onEstadoRef.current = onEstadoChange;

  const montarEstado = useCallback((): EstadoPlayerBanco => ({
    idx,
    selecionada,
    respostas: respostasConfirmadas,
    acertos,
    erros,
    erradas: questoesErradas.map(e => ({ id: String(e.q.id), suaResposta: e.suaResposta, respostaCorreta: e.respostaCorreta })),
    eliminadas,
    vistas: Array.from(vistas),
    tempoQuestao: tempoRef.current,
  }), [idx, selecionada, respostasConfirmadas, acertos, erros, questoesErradas, eliminadas, vistas]);

  const montarEstadoRef = useRef(montarEstado);
  montarEstadoRef.current = montarEstado;

  useEffect(() => {
    onEstadoRef.current?.(montarEstado());
  }, [montarEstado]);

  useEffect(() => {
    const gravarAgora = () => onEstadoRef.current?.(montarEstadoRef.current());
    const aoEsconder = () => { if (document.visibilityState === "hidden") gravarAgora(); };
    window.addEventListener("offline", gravarAgora);
    window.addEventListener("pagehide", gravarAgora);
    document.addEventListener("visibilitychange", aoEsconder);
    return () => {
      window.removeEventListener("offline", gravarAgora);
      window.removeEventListener("pagehide", gravarAgora);
      document.removeEventListener("visibilitychange", aoEsconder);
    };
  }, []);

  useEffect(() => {
    if (!userId || questoes.length === 0) return;
    const ids = questoes.map(q => q.id);
    getAnotacoesDeQuestoes(userId, 'banco' as any, ids).then(setAnotacoes).catch(() => {});
  }, [userId, questoes]);

  useEffect(() => {
    if (!respondida && questaoAtual) {
      timerRef.current = setInterval(() => {
        if (document.hidden) return; // só conta tempo com a aba visível
        setTempoQuestao(p => p + 1);
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [respondida, questaoAtual]);

  useEffect(() => {
    if (questaoAtual) {
      setVistas(prev => new Set([...prev, idx]));
    }
  }, [idx, questaoAtual]);

  useEffect(() => {
    if (respondida && questaoAtual && !questaoAtual.comentario) {
      buscarComentarioSobDemanda(questaoAtual.id).catch(() => {});
    }
  }, [respondida, questaoAtual]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;

      const tecla = e.key.toUpperCase();
      const numeros = ["1", "2", "3", "4", "5"];
      const letras = ["A", "B", "C", "D", "E"];

      if (!respondida && questaoAtual?.tipo_questao === 'multipla_escolha' && questaoAtual?.alternativas) {
        let letraAlvo: string | null = null;
        const idxNum = numeros.indexOf(tecla);
        if (idxNum >= 0) letraAlvo = letras[idxNum];
        else if (letras.includes(tecla)) letraAlvo = tecla;

        if (letraAlvo) {
          const existe = questaoAtual!.alternativas.some(a => a.letra === letraAlvo);
          const elims = eliminadas[idx] || [];
          if (existe && !elims.includes(letraAlvo)) {
            e.preventDefault();
            setSelecionada(letraAlvo);
            return;
          }
        }
      } else if (!respondida && questaoAtual?.tipo_questao === 'certo_errado') {
        if (tecla === "1" || tecla === "C") { e.preventDefault(); setSelecionada("C"); return; }
        if (tecla === "2" || tecla === "E") { e.preventDefault(); setSelecionada("E"); return; }
      }

      if (e.key === "Enter" && selecionada && !respondida) {
        e.preventDefault();
        handleResponder();
        return;
      }

      if (e.key === "ArrowLeft") { e.preventDefault(); voltar(); return; }
      if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        if (respondida) avancar();
        return;
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [idx, respondida, selecionada, questaoAtual, eliminadas, handleResponder, avancar, voltar]);

  // ===== 7. RENDER =====
  return (
    <div data-rf-player className="flex flex-col h-full min-h-[calc(100vh-200px)] bg-background">
      {/* Cabeçalho do player */}
      <header className="shrink-0 bg-surface/80 backdrop-blur-md border-b border-border px-4 py-3">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          {/* Título + status */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold">{questaoAtual ? `Questão ${idx + 1} de ${total}` : "Carregando..."}</span>
              <span className="text-xs text-foreground/50 hidden sm:inline">|</span>
              <span className="text-xs text-foreground/60">
                {respondidas} respondida{respondidas !== 1 ? "s" : ""} · {acertos} acerto{acertos !== 1 ? "s" : ""} · {erros} erro{erros !== 1 ? "s" : ""}
              </span>
            </div>
            {resumoFiltro && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/5 px-2.5 py-1 text-[10px] font-medium text-primary">
                <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                {resumoFiltro}
              </span>
            )}
          </div>

          {/* Timer + botão Sair */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 text-xs font-medium text-foreground/50 tabular-nums">
              <Clock className="h-3.5 w-3.5" />
              {formatarTempo(tempoQuestao)}
            </div>
            <button
              onClick={onSair}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground/70 hover:bg-surface-2 transition-colors"
            >
              <X className="h-3.5 w-3.5" />
              Sair
            </button>
          </div>
        </div>
      </header>

      {/* Aviso de conexão: não bloqueia, a sessão continua nesta questão */}
      <AvisoSemInternet
        className="mx-4 mt-3 max-w-4xl self-center"
        mensagem="Você está sem internet por enquanto. Você continua nesta questão e nada foi perdido; as questões desta sessão já estão no aparelho. Para filtrar e sortear questões novas, espere a conexão voltar."
      />

      {/* Corpo: QuestaoCard */}
      <main className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto w-full p-4 sm:p-6 pb-8">
          {questaoAtual && (
            <QuestaoComCaneta
              numero={idx + 1}
              total={total}
              ano={questaoAtual.ano}
              area={questaoAtual.disciplina}
              instituicao={questaoAtual.banca}
              enunciado={questaoAtual.enunciado}
              imagens={questaoAtual.imagem_url ? [questaoAtual.imagem_url] : []}
              tipo={questaoAtual.tipo_questao}
              alternativas={alternativasView}
              selecionada={selecionadaAtual}
              eliminadas={eliminadasAtuais}
              correta={respondida ? correta : null}
              comentario={respondida ? questaoAtual.comentario : null}
              comentarioOficial={questaoAtual.comentario}
              revelar={respondida}
              permitirEliminar={!respondida}
              onSelecionar={(letra) => !respondida && setSelecionada(letra)}
              onEliminar={toggleEliminada}
              questaoId={questaoAtual.id}
              anotacoes={anotacoes.get(questaoAtual.id) ?? []}
              onGrifar={(campo, cor, texto, rects) => handleGrifar(questaoAtual.id, campo, cor, texto, rects)}
              onRemoverGrifo={handleRemoverGrifo}
              onTrocarCorGrifo={handleTrocarCorGrifo}
              grifarAtivo={true}
            />
          )}
        </div>
      </main>

      {/* Rodapé: controles de navegação */}
      <footer className="shrink-0 bg-surface/80 backdrop-blur-md border-t border-border p-4">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              onClick={voltar}
              disabled={idx === 0}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-4 py-2.5 text-sm font-medium text-foreground/70 hover:bg-surface-2 disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <ArrowLeft className="h-4 w-4" /> Anterior
            </button>

            {!respondida ? (
              <button
                onClick={handleResponder}
                disabled={!selecionada || salvando}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50"
              >
                {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                Responder
              </button>
            ) : (
              <button
                onClick={avancar}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-bold text-primary-foreground"
              >
                Próxima Questão
              </button>
            )}

            <button
              onClick={avancar}
              disabled={!respondida || (idx === total - 1 && vistas.size === total)}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-4 py-2.5 text-sm font-medium text-foreground/70 hover:bg-surface-2 disabled:opacity-30 disabled:cursor-not-allowed"
            >
              Próxima <ArrowRight className="h-4 w-4" />
            </button>

            <button
              onClick={proximaAleatoria}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-4 py-2.5 text-sm font-medium text-foreground/70 hover:bg-surface-2 hover:border-primary hover:text-primary transition-colors"
              title="Próxima aleatória (não repete enquanto houver não vistas)"
            >
              <Shuffle className="h-4 w-4" /> Aleatória
            </button>

            <button
              onClick={() => {}}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-4 py-2.5 text-sm font-medium text-foreground/70 hover:bg-surface-2"
              title="Painel de navegação (em breve)"
            >
              <Grid className="h-4 w-4" /> Painel
            </button>

            {erros > 0 && (
              <button
                onClick={() => setModalEnviar(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-4 py-2.5 text-sm font-semibold text-accent hover:bg-accent/20 transition-colors"
              >
                <Send className="h-4 w-4" /> Enviar {erros} erro{erros > 1 ? "s" : ""}
              </button>
            )}
          </div>
        </div>
      </footer>

      {/* Modal Enviar Erros */}
      {modalEnviar && (
        <EnviarErrosModal
          listaId="banco-questoes"
          listaTitulo="Banco de Questões"
          questoesErradas={errosFormatados}
          onClose={(enviou) => { setModalEnviar(false); if (enviou) onSair(); }}
        />
      )}
    </div>
  );
}