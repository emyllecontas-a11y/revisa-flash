// Página do caderno de um assunto: ler, escrever e trazer anotações novas.
import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, NotebookPen, RotateCcw, Sparkles, Undo2 } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { FolhaDoCaderno } from '@/components/cerebro/caderno/FolhaDoCaderno';
import { Button } from '@/components/ui/button';
import { useAppUser } from '@/contexts/UserContext';
import { useRecursosDesktop } from '@/hooks/useRecursosDesktop';
import {
  assinaturaDasNotas, juntarCadernos, marcarIncluidas, montarLotes, notasNovas, numerosNaoAnotados,
} from '@/lib/caderno/caderno';
import { acrescentar } from '@/lib/caderno/folha';
import { CardsDosGrifos } from '@/components/cerebro/caderno/CardsDosGrifos';
import { CORES_NEON, type ChaveCor } from '@/lib/coresGrifo';
import { SENTIDO_DO_GRIFO } from '@/lib/grifos';
import { carregarGrifos } from '@/services/grifosDoAssunto';
import {
  carregarCaderno, gravarLocal, salvarCaderno, type AlvoDoCaderno, type CadernoSalvo,
} from '@/services/cadernoDoAssuntoService';
import { observarDicionario } from '@/services/notas/dicionarioDeAssuntos';
import { chavesDoAssunto, notaDoAssunto } from '@/services/notas/historicoDoAssunto';
import { observarNotas } from '@/services/notas/notasRepositorio';
import type { StudyNote } from '@/services/notas/tipos';
import { perguntarIa, type CodigoErroPergunta } from '@/services/perguntarIa';

const ERROS: Record<CodigoErroPergunta, string> = {
  nao_configurada: 'A IA está desligada ou não foi configurada.',
  limite_diario: 'O limite gratuito de hoje acabou. Tente amanhã.',
  sem_internet: 'Sem internet. Seu caderno continua salvo.',
  erro: 'Não foi possível organizar as anotações.',
};

const TIPOS: AlvoDoCaderno['tipo'][] = ['disciplina', 'topico', 'subtopico'];

export default function CadernoPage() {
  const desktop = useRecursosDesktop();
  const { user } = useAppUser();
  const { tipo, id } = useParams();
  if (!desktop) return <Navigate to="/" replace />;
  if (!TIPOS.includes(tipo as AlvoDoCaderno['tipo']) || !id) return <Navigate to="/conteudo" replace />;
  return (
    <AppShell breadcrumb="Meu Caderno">
      {user?.id && (
        <Caderno key={`${user.id}|${tipo}|${id}`} alvo={{ userId: user.id, tipo: tipo as AlvoDoCaderno['tipo'], assuntoId: id }} />
      )}
    </AppShell>
  );
}

/** Nome do assunto e as mesmas anotações da página do assunto. */
function useAssunto({ userId, tipo, assuntoId }: AlvoDoCaderno) {
  const [notas, setNotas] = useState<StudyNote[] | null>(null);
  const [assunto, setAssunto] = useState<{ nome: string; chaves: Set<string> } | null>(null);
  useEffect(() => {
    let vivo = true;
    const parar: (() => void)[] = [];
    const guardar = (fn: () => void) => (vivo ? parar.push(fn) : fn());
    observarNotas(userId, (l) => vivo && setNotas(l)).then(guardar).catch(() => {});
    observarDicionario(userId, (dicionario) => {
      const a = dicionario.find((x) => x.tipo === tipo && x.id === assuntoId);
      if (vivo && a) setAssunto({ nome: a.nome, chaves: chavesDoAssunto(a, dicionario) });
    }).then(guardar).catch(() => {});
    return () => {
      vivo = false;
      parar.forEach((fn) => fn());
    };
  }, [userId, tipo, assuntoId]);

  if (!notas || !assunto) return null;
  const doAssunto = notas.filter((n) => notaDoAssunto(n, assunto.chaves));
  const ids = new Set(doAssunto.map((n) => n.id));
  return { nome: assunto.nome, notas: doAssunto.filter((n) => !(n.conflito_de && ids.has(n.conflito_de))) };
}

const EM_BRANCO: CadernoSalvo = { conteudo: '', assinatura: '', incluidas: {}, atualizadoEm: '', naNuvem: true };

function Caderno({ alvo }: { alvo: AlvoDoCaderno }) {
  const navigate = useNavigate();
  const assunto = useAssunto(alvo);
  const [grifos, setGrifos] = useState<StudyNote[]>([]);
  useEffect(() => {
    carregarGrifos(alvo).then(setGrifos).catch((e) => console.warn('[caderno] grifos:', e));
  }, []);
  // A referência tem sempre o texto mais novo; "versao" manda redesenhar a folha
  const atual = useRef<CadernoSalvo>(EM_BRANCO);
  const [carga, setCarga] = useState<'carregando' | 'pronto' | 'falhou'>('carregando');
  const [versao, setVersao] = useState(0);
  const [, redesenhar] = useState(0);
  const [situacao, setSituacao] = useState<'' | 'salvando' | 'salvo' | 'local'>('');
  const [progresso, setProgresso] = useState('');
  const [erro, setErro] = useState('');
  const [fora, setFora] = useState(0);
  const [anterior, setAnterior] = useState<CadernoSalvo | null>(null);
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined);
  const fila = useRef(Promise.resolve());
  const controle = useRef<AbortController | null>(null);

  const enviar = () => {
    clearTimeout(espera.current);
    espera.current = undefined;
    const copia = atual.current;
    fila.current = fila.current.then(async () => {
      const salvo = await salvarCaderno(alvo, copia);
      if (atual.current === copia) {
        atual.current = salvo;
        setSituacao(salvo.naNuvem ? 'salvo' : 'local');
      }
    });
  };

  /** Grava no aparelho na hora e na nuvem logo depois de parar de digitar. */
  const guardar = (mudanca: Partial<CadernoSalvo>) => {
    atual.current = { ...atual.current, ...mudanca, atualizadoEm: new Date().toISOString(), naNuvem: false };
    gravarLocal(alvo, atual.current);
    setSituacao('salvando');
    clearTimeout(espera.current);
    espera.current = setTimeout(enviar, 1200);
  };

  const abrir = () => {
    setCarga('carregando');
    void carregarCaderno(alvo).then((c) => {
      if (c === 'falhou') return setCarga('falhou');
      atual.current = c ?? EM_BRANCO;
      setVersao((v) => v + 1);
      setCarga('pronto');
    });
  };

  useEffect(() => {
    abrir();
    return () => {
      controle.current?.abort();
      if (espera.current) enviar();
    };
    // alvo não muda: o componente é recriado a cada assunto
  }, []);

  // Caderno feito antes desta tela: descobre o que já estava nele
  useEffect(() => {
    const c = atual.current;
    if (carga !== 'pronto' || !assunto || c.incluidas) return;
    const ja = c.assinatura === assinaturaDasNotas(assunto.notas)
      ? assunto.notas
      : assunto.notas.filter((n) => n.updated_at <= c.atualizadoEm);
    atual.current = { ...c, incluidas: marcarIncluidas(ja) };
    redesenhar((v) => v + 1);
  }, [carga, assunto]);

  if (carga === 'falhou') {
    return (
      <div className="space-y-3">
        <p role="alert">Não consegui abrir seu caderno. Confira a internet.</p>
        <Button type="button" onClick={abrir}>Tentar de novo</Button>
      </div>
    );
  }
  if (carga === 'carregando' || !assunto) return <p role="status" className="text-sm text-muted-foreground">Abrindo...</p>;

  const { nome, notas } = assunto;
  const temTexto = !!atual.current.conteudo.trim();
  const novas = notasNovas(notas, atual.current.incluidas ?? {});
  const suspeitos = temTexto ? numerosNaoAnotados(atual.current.conteudo, [...notas, ...grifos]) : [];
  const grifosNovos = notasNovas(grifos, atual.current.incluidas ?? {});

  const organizar = async (doZero: boolean, origem: StudyNote[] = novas) => {
    if (doZero && temTexto && !window.confirm('Refazer do zero apaga o que você escreveu ou mudou neste caderno. Continuar?')) return;
    const quais = doZero ? [...notas, ...grifos] : origem;
    const { lotes, fora: sobrou } = montarLotes(quais);
    if (!lotes.length) return;
    const pedido = new AbortController();
    controle.current = pedido;
    setErro('');
    const partes: string[] = [];
    for (const [i, lote] of lotes.entries()) {
      setProgresso(lotes.length > 1 ? `Organizando parte ${i + 1} de ${lotes.length}...` : 'Organizando...');
      const r = await perguntarIa(
        {
          tarefa: 'caderno',
          assunto: nome.slice(0, 300),
          pergunta: 'caderno',
          anotacoes: lote.map(({ numero, dia, texto }) => ({ numero, dia, texto })),
        },
        pedido.signal,
      );
      if (pedido.signal.aborted) return;
      if (r.tipo === 'erro') {
        setProgresso('');
        setErro(r.mensagem ?? ERROS[r.codigo]);
        return;
      }
      partes.push(r.texto);
    }
    const enviadas = new Set(lotes.flat().map((p) => p.id));
    const marcas = marcarIncluidas(quais.filter((n) => enviadas.has(n.id)));
    const resposta = juntarCadernos(partes);
    setAnterior(atual.current);
    guardar({
      conteudo: doZero ? resposta : acrescentar(atual.current.conteudo, resposta),
      incluidas: doZero ? marcas : { ...atual.current.incluidas, ...marcas },
      assinatura: assinaturaDasNotas(notas),
    });
    setVersao((v) => v + 1);
    setFora(sobrou);
    setProgresso('');
  };

  const desfazer = () => {
    if (!anterior) return;
    guardar({ conteudo: anterior.conteudo, incluidas: anterior.incluidas, assinatura: anterior.assinatura });
    setAnterior(null);
    setVersao((v) => v + 1);
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={() => navigate(-1)}>
          <ArrowLeft aria-hidden="true" /> Voltar
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => navigate(`/cerebro/assunto/${alvo.tipo}/${alvo.assuntoId}`)}>
          <NotebookPen aria-hidden="true" /> Anotações originais
        </Button>
        <span className="ml-auto text-xs text-muted-foreground" role="status">
          {situacao === 'salvando' ? 'Salvando...' : situacao === 'salvo' ? 'Salvo' : situacao === 'local' ? 'Salvo só neste aparelho' : ''}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {novas.length > 0 && (
          <Button type="button" onClick={() => void organizar(false)} disabled={!!progresso} className="rounded-xl shadow-none">
            <Sparkles aria-hidden="true" />
            {progresso || (temTexto ? `Trazer anotações novas (${novas.length})` : `Organizar minhas anotações (${novas.length})`)}
          </Button>
        )}
        {grifosNovos.length > 0 && (
          <Button type="button" variant="outline" onClick={() => void organizar(false, grifosNovos)} disabled={!!progresso}>
            <Sparkles aria-hidden="true" /> {progresso || `Trazer grifos dos PDFs (${grifosNovos.length})`}
          </Button>
        )}
        {temTexto && notas.length + grifos.length > 0 && (
          <Button type="button" variant="outline" size="sm" onClick={() => void organizar(true)} disabled={!!progresso}>
            <RotateCcw aria-hidden="true" /> Refazer do zero
          </Button>
        )}
        {anterior && (
          <Button type="button" variant="outline" size="sm" onClick={desfazer}>
            <Undo2 aria-hidden="true" /> Desfazer a última organização
          </Button>
        )}
      </div>
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {Object.entries(SENTIDO_DO_GRIFO).map(([chave, s]) => (
          <span key={chave} className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: CORES_NEON[chave as ChaveCor].dot }} />
            {s.cor}: {s.sentido}
          </span>
        ))}
      </p>
      {grifos.length > 0 && <CardsDosGrifos userId={alvo.userId} assunto={nome} grifos={grifos} />}
      <p className="text-xs text-muted-foreground">
        Organizado por IA, confira. Ao organizar, as anotações e os grifos vão para a Cloudflare: não inclua dados de pacientes.
      </p>
      {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
      {fora > 0 && <p className="text-sm text-warning">{fora} trechos não couberam. Clique de novo em "Trazer anotações novas".</p>}
      {suspeitos.length > 0 && (
        <p className="text-sm text-warning">Confira estes números, que não estão nas suas anotações: {suspeitos.join(', ')}</p>
      )}

      <FolhaDoCaderno titulo={nome} texto={atual.current.conteudo} versao={versao} onMudar={(conteudo) => guardar({ conteudo })} />
    </div>
  );
}
