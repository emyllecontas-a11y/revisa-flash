import { PainelNotasRelacionadas } from '@/components/integracoes/PainelNotasRelacionadas';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Plus } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { useNotasDoDia } from '@/components/cerebro/useNotasDoDia';
import { RevisaoView, type NivelDeRevisao } from '@/components/revisao/RevisaoView';
import { ResumoDaRevisao } from '@/components/revisao/ResumoDaRevisao';
import { Button } from '@/components/ui/button';
import { useRegistrarContextoDeTela } from '@/contexts/ContextoEstudoContext';
import { useAppUser } from '@/contexts/UserContext';
import { useRecursosDesktop } from '@/hooks/useRecursosDesktop';
import { getDb } from '@/lib/db';
import { concluirRevisaoComDesfazer } from '@/services/concluirRevisao';
import { desfazer, listarRegistros } from '@/services/desfazerService';
import { aindaVence, montarFila, type ItemDaFila, type RevisaoGravada } from '@/services/filaDeRevisao';
import { notaDoAssunto } from '@/services/notas/historicoDoAssunto';
import { revisoesConcluidasNoDia } from '@/services/resumoDoDiaService';
import type { StudyNote } from '@/services/notas/tipos';
import { localDateStr } from '@/utils/date';
import { lerLimite } from '@/utils/limiteRevisoes';

export default function RevisarPage() {
  const desktop = useRecursosDesktop();
  const { user } = useAppUser();
  if (!desktop) return <Navigate to="/calendario" replace />;
  return (
    <AppShell breadcrumb="Revisão">
      {user?.id && <Revisar key={user.id} userId={user.id} />}
    </AppShell>
  );
}

async function lerRevisoes(userId: string): Promise<RevisaoGravada[]> {
  const db: any = await getDb();
  const ler = async (colecao: string, kind: 'topico' | 'subtopico') => {
    const docs = await db[colecao].find({ selector: { user_id: userId, isDeleted: { $ne: true } } }).exec();
    return docs.map((d: any) => {
      const r = d.toJSON();
      return { ...r, kind, assuntoId: kind === 'topico' ? r.topico_id : r.subtopico_id } as RevisaoGravada;
    });
  };
  return [...(await ler('revisoes', 'topico')), ...(await ler('revisoes_subtopico', 'subtopico'))];
}

const resumido = (i: ItemDaFila) => ({
  id: i.id, nome: i.topicName, disciplina: i.discipline, nivel: (i.review_level || 1) as NivelDeRevisao,
});

function Revisar({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const [revisoes, setRevisoes] = useState<RevisaoGravada[] | null>(null);
  const [erro, setErro] = useState(false);
  const [incluirTodas, setIncluirTodas] = useState(false);
  const [fila, setFila] = useState<ItemDaFila[] | null>(null);
  const [concluidas, setConcluidas] = useState<ItemDaFila[]>([]);
  const [puladas, setPuladas] = useState<ItemDaFila[]>([]);
  const [revelada, setRevelada] = useState<string | null>(null);
  const [aviso, setAviso] = useState<ItemDaFila | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [desfazendo, setDesfazendo] = useState(false);
  const ocupado = useRef(false); // trava contra clique duplo

  const carregar = useCallback(async () => {
    try {
      setRevisoes(await lerRevisoes(userId));
      setErro(false);
    } catch (e) {
      console.error('[revisar]', e);
      setErro(true);
    }
  }, [userId]);

  useEffect(() => {
    let vivo = true;
    const subs: { unsubscribe: () => void }[] = [];
    void carregar();
    getDb()
      .then((db: any) => {
        if (vivo) for (const c of ['revisoes', 'revisoes_subtopico']) subs.push(db[c].$.subscribe(() => void carregar()));
      })
      .catch(() => {});
    return () => {
      vivo = false;
      subs.forEach((s) => s.unsubscribe());
    };
  }, [carregar]);

  // A fila é fixada na entrada. Enquanto estiver vazia e nada foi feito, espera a sincronização.
  const semAcoes = concluidas.length === 0 && puladas.length === 0;
  useEffect(() => {
    if (!revisoes || (fila && (fila.length > 0 || !semAcoes))) return;
    const hoje = localDateStr();
    const nova = montarFila(revisoes, {
      incluirTodas,
      limite: lerLimite(),
      concluidasHoje: revisoesConcluidasNoDia(listarRegistros(), hoje).length,
    }).filter((i) => !puladas.some((p) => p.id === i.id));
    if (!fila || nova.length > 0) setFila(nova);
  }, [revisoes, fila, incluirTodas, semAcoes, puladas]);

  const feitas = new Set([...concluidas, ...puladas].map((i) => i.id));
  const restantes = (fila ?? []).filter((i) => !feitas.has(i.id) && aindaVence(i, revisoes ?? []));
  const atual = restantes[0];

  useRegistrarContextoDeTela(
    !atual ? null
    : atual.kind === 'topico' ? { topicoId: atual.assuntoId }
    : { subtopicoNome: atual.topicName, disciplinaNome: atual.discipline },
  );

  const falhou = useCallback(() => {
    toast.error('Não foi possível salvar. Copie o texto antes de sair.');
  }, []);
  const [hoje] = useState(() => localDateStr());
  const assuntoDaPagina = { tipo: atual?.kind ?? ('topico' as const), id: atual?.assuntoId ?? '' };
  const notas = useNotasDoDia(userId, hoje, falhou, (id) => notas.avisarExclusao(id), undefined, assuntoDaPagina);

  const chaves = new Set(atual ? [`${atual.kind}:${atual.assuntoId}`] : []);
  const doAssunto = notas.lista.filter(
    (n) =>
      notaDoAssunto(n, chaves) ||
      (n.id === notas.editada.current && !n.vinculos_rejeitados.some((c) => chaves.has(c))),
  );
  // Cada nota aparece uma vez, no primeiro grupo que servir
  let sobra = doAssunto;
  const grupo = (serve: (n: StudyNote) => boolean) => {
    const ids = new Set(sobra.filter(serve).map((n) => n.id));
    sobra = sobra.filter((n) => !ids.has(n.id));
    return ids.size ? notas.blocos((n) => ids.has(n.id)) : null;
  };
  const anotacoes = {
    importantes: grupo((n) => n.marcadores.includes('importante')),
    erros: grupo((n) => n.marcadores.includes('errei')),
    duvidas: grupo((n) => n.marcadores.includes('duvida') && !n.duvida_resolvida_em),
    demais: grupo(() => true),
  };

  const concluir = async () => {
    if (!atual || ocupado.current) return;
    ocupado.current = true;
    setSalvando(true);
    try {
      const plano = await concluirRevisaoComDesfazer(atual, userId);
      await carregar();
      setConcluidas((l) => [...l, atual]);
      setAviso(plano ? atual : null);
    } catch (e) {
      console.error('[revisar]', e);
      toast.error('Não foi possível concluir a revisão.');
    } finally {
      ocupado.current = false;
      setSalvando(false);
    }
  };

  const desfazerUltima = async () => {
    if (!aviso || ocupado.current) return;
    ocupado.current = true;
    setDesfazendo(true);
    try {
      const resultado = await desfazer(`rev:${aviso.id}`);
      await carregar();
      if (resultado === 'ok') setConcluidas((l) => l.filter((i) => i.id !== aviso.id));
      else toast.error('Não dá mais para desfazer: esta revisão mudou depois.');
      setAviso(null);
    } catch (e) {
      console.error('[revisar]', e);
      toast.error('Não foi possível desfazer.');
    } finally {
      ocupado.current = false;
      setDesfazendo(false);
    }
  };

  const estado = erro ? 'erro'
    : !fila ? 'carregando'
    : atual ? 'revisando'
    : semAcoes ? 'vazia'
    : 'resumo';
  const feitasNaFila = concluidas.length + puladas.length;

  return (
    <>
      <RevisaoView
        estado={estado}
        posicao={feitasNaFila + 1}
        total={feitasNaFila + restantes.length}
        incluirAtrasadas={incluirTodas}
        onMudarIncluirAtrasadas={(v) => {
          setIncluirTodas(v);
          setFila(null);
        }}
        onVoltar={() => navigate('/calendario')}
        onAbrirCalendario={() => navigate('/calendario')}
        assunto={
          atual && {
            nome: atual.topicName,
            disciplina: atual.discipline,
            nivel: (atual.review_level || 1) as NivelDeRevisao,
            atrasada: atual.atrasada,
            eraPara: atual.atrasada ? new Date(atual.nextReviewDate).toLocaleDateString('pt-BR') : undefined,
          }
        }
        revelado={!!atual && revelada === atual.id}
        onRevelar={() => setRevelada(atual?.id ?? null)}
        anotacoes={anotacoes}
        novaAnotacao={
          <Button type="button" variant="outline" onClick={() => void notas.criar()} className="rounded-xl shadow-none">
            <Plus aria-hidden="true" />
            Anotar neste assunto
          </Button>
        }
        onConcluir={() => void concluir()}
        onPular={() => {
          if (!atual || ocupado.current) return;
          setPuladas((l) => [...l, atual]);
          setAviso(null);
        }}
        salvando={salvando}
        desabilitado={desfazendo}
        avisoConcluida={aviso && { nome: aviso.topicName }}
        onDesfazer={() => void desfazerUltima()}
        desfazendo={desfazendo}
        onTentarDeNovo={() => void carregar()}
        resumo={{ concluidas: concluidas.map(resumido), puladas: puladas.map(resumido) }}
      />
      {atual && revelada === atual.id && (
        <ResumoDaRevisao key={atual.id} assunto={`${atual.discipline}: ${atual.topicName}`} notas={doAssunto} />
      )}
      {atual && revelada === atual.id && (
        <PainelNotasRelacionadas
          key={atual.id}
          userId={userId}
          disciplinaNome={atual.discipline}
          topicoNome={atual.kind === 'topico' ? atual.topicName : null}
          subtopicoNome={atual.kind === 'subtopico' ? atual.topicName : null}
          maximo={3}
          ocultar={doAssunto.map((n) => n.id)}
          className="mx-auto mt-4 w-full max-w-3xl"
        />
      )}
      {notas.dialogo}
    </>
  );
}
