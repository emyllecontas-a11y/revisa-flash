import { useCallback, useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Plus } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { CadernoDoAssunto } from '@/components/cerebro/caderno/CadernoDoAssunto';
import { ApelidosDoAssunto } from '@/components/cerebro/ApelidosDoAssunto';
import { PaginaDoAssunto, type SecaoDoAssunto, type StatusDoAssunto } from '@/components/cerebro/PaginaDoAssunto';
import { PerguntarIaConectado } from '@/components/cerebro/PerguntarIaConectado';
import { ConceitosDoAssunto } from '@/components/cerebro/conexoes/ConceitosDoAssunto';
import { useNotasDoDia } from '@/components/cerebro/useNotasDoDia';
import { NavegacaoDoAssunto } from '@/components/integracoes/NavegacaoDoAssunto';
import { PainelCardsRelacionados } from '@/components/integracoes/PainelCardsRelacionados';
import { Button } from '@/components/ui/button';
import { useAppUser } from '@/contexts/UserContext';
import { useRecursosDesktop } from '@/hooks/useRecursosDesktop';
import { getDb } from '@/lib/db';
import { type Assunto } from '@/lib/notas/reconhecerAssuntos';
import { criarApelido, excluirApelido, observarApelidos, type Apelido } from '@/services/notas/apelidosRepositorio';
import {
  apelidoRepetido, chavesDoAssunto, diasDeEstudo, notaDoAssunto, separarPorAba,
  type RegistroDeEstudo, type RevisaoFeita,
} from '@/services/notas/historicoDoAssunto';
import { localDateStr, parseLocalDate } from '@/utils/date';

type Tipo = Assunto['tipo'];
const TIPOS: Tipo[] = ['disciplina', 'topico', 'subtopico'];

export default function AssuntoPage() {
  const desktop = useRecursosDesktop();
  const { user } = useAppUser();
  const { tipo, id } = useParams();
  if (!desktop) return <Navigate to="/" replace />;
  if (!TIPOS.includes(tipo as Tipo) || !id) return <Navigate to="/cerebro" replace />;
  return (
    <AppShell breadcrumb="Meu Segundo Cérebro">
      {user?.id && <Assunto_ key={`${user.id}|${tipo}|${id}`} userId={user.id} tipo={tipo as Tipo} id={id} />}
    </AppShell>
  );
}

/** Registros de estudo, revisões e status, acompanhando o banco local. */
function useHistorico(userId: string, tipo: Tipo, id: string) {
  const [registros, setRegistros] = useState<RegistroDeEstudo[]>([]);
  const [revisoes, setRevisoes] = useState<RevisaoFeita[]>([]);
  const [subRevisoes, setSubRevisoes] = useState<RevisaoFeita[]>([]);
  const [status, setStatus] = useState<StatusDoAssunto>();
  useEffect(() => {
    let vivo = true;
    const subs: { unsubscribe: () => void }[] = [];
    getDb()
      .then((db: any) => {
        if (!vivo) return;
        const observar = (nome: string, guardar: (l: any[]) => void) =>
          subs.push(db[nome].find({ selector: { user_id: userId } }).$.subscribe((docs: any[]) => guardar(docs.map((d) => d.toJSON()))));
        observar('study_records', (l) => setRegistros(l.filter((r) => r.isDeleted !== true)));
        observar('revisoes', setRevisoes);
        observar('revisoes_subtopico', setSubRevisoes);
        if (tipo !== 'disciplina') {
          observar(tipo === 'topico' ? 'topics' : 'subtopicos', (l) => setStatus(l.find((x) => x.id === id)?.status));
        }
      })
      .catch(() => {});
    return () => {
      vivo = false;
      subs.forEach((s) => s.unsubscribe());
    };
  }, [userId, tipo, id]);
  return { registros, revisoes: [...revisoes, ...subRevisoes], status };
}

const dataPorExtenso = (dia: string) =>
  parseLocalDate(dia).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

function Assunto_({ userId, tipo, id }: { userId: string; tipo: Tipo; id: string }) {
  const navigate = useNavigate();
  const primeiraTela = useLocation().key === 'default';
  const [hoje] = useState(() => localDateStr());
  const [secao, setSecao] = useState<SecaoDoAssunto>('duvidas');
  const falhou = useCallback((e: unknown) => {
    toast.error(
      /quota/i.test(String((e as Error)?.name) + String((e as Error)?.message))
        ? 'O armazenamento está cheio. Copie o texto antes de sair.'
        : 'Não foi possível salvar. Copie o texto antes de sair.',
    );
  }, []);
  const notas = useNotasDoDia(userId, hoje, falhou, (notaId) => notas.avisarExclusao(notaId), () => setSecao('todas'), { tipo, id });
  const { registros, revisoes, status } = useHistorico(userId, tipo, id);

  const [apelidos, setApelidos] = useState<Apelido[]>([]);
  const [valor, setValor] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    let vivo = true;
    let parar = () => {};
    observarApelidos(userId, (l) => vivo && setApelidos(l.filter((a) => a.tipo === tipo && a.alvo_id === id)))
      .then((fn) => (vivo ? (parar = fn) : fn()))
      .catch(() => {});
    return () => {
      vivo = false;
      parar();
    };
  }, [userId, tipo, id]);

  const dicionario = notas.dicionario ?? [];
  const assunto = dicionario.find((a) => a.tipo === tipo && a.id === id);
  const chaves = assunto ? chavesDoAssunto(assunto, dicionario) : new Set<string>();

  // O bloco em que se digita não some no meio da edição, a não ser que o vínculo seja removido no ×
  const doAssunto = notas.lista.filter(
    (n) =>
      notaDoAssunto(n, chaves) ||
      (n.id === notas.editada.current && !n.vinculos_rejeitados.some((c) => chaves.has(c))),
  );
  // A cópia de um conflito aparece dentro do original; não conta de novo
  const ids = new Set(doAssunto.map((n) => n.id));
  const contaveis = doAssunto.filter((n) => !(n.conflito_de && ids.has(n.conflito_de)));
  const abas = separarPorAba(contaveis);
  const blocos = (lista: typeof contaveis) => {
    const quais = new Set(lista.map((n) => n.id));
    return lista.length ? notas.blocos((n) => quais.has(n.id)) : null;
  };
  const aba = (lista: typeof contaveis) => ({ total: lista.length, anotacoes: blocos(lista) });
  const dias = [...new Set(abas.todas.map((n) => n.dia))];

  const adicionarApelido = async () => {
    const novo = valor.trim();
    if (!novo || !assunto) return;
    if (apelidoRepetido(novo, [assunto.nome, ...apelidos.map((a) => a.apelido)])) {
      setErro('Este apelido já existe neste assunto.');
      return;
    }
    setSalvando(true);
    try {
      await criarApelido(userId, tipo, id, novo);
      setValor('');
    } catch {
      setErro('Não foi possível salvar o apelido.');
    } finally {
      setSalvando(false);
    }
  };

  const estado = notas.erroDeCarga
    ? 'erro'
    : notas.carregando || notas.dicionario === null
      ? 'carregando'
      : !assunto
        ? 'inexistente'
        : contaveis.length === 0
          ? 'vazia'
          : 'pronta';

  return (
    <>
      <PaginaDoAssunto
        estado={estado}
        tipo={tipo}
        nome={assunto?.nome ?? ''}
        disciplina={dicionario.find((a) => a.tipo === 'disciplina' && a.id === assunto?.disciplinaId)?.nome}
        status={status}
        onVoltar={() => (primeiraTela ? navigate('/cerebro') : navigate(-1))}
        onAbrirEmConteudos={() =>
          navigate(
            !assunto ? '/conteudo' : tipo === 'disciplina' ? `/conteudo?disciplina_id=${id}` : `/conteudo?topic_id=${assunto.topicoId ?? id}`,
          )
        }
        novaAnotacao={
          assunto && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                onClick={() => void notas.criar()}
                className="rounded-xl font-semibold shadow-none"
              >
                <Plus aria-hidden="true" />
                Anotar neste assunto
              </Button>
              <CadernoDoAssunto tipo={tipo} id={id} nome={assunto.nome} className="h-9 rounded-xl px-4 text-sm" />
              <PerguntarIaConectado
                nomeDoAssunto={assunto.nome}
                notas={contaveis}
                carregando={notas.carregando}
              />
            </div>
          )
        }
        duvidas={aba(abas.duvidas)}
        erros={aba(abas.erros)}
        importantes={aba(abas.importantes)}
        tarefas={aba([...abas.tarefas].sort((a, b) => Number(!!a.tarefa_feita_em) - Number(!!b.tarefa_feita_em)))}
        todas={{
          total: abas.todas.length,
          dias: dias.map((dia) => {
            const doDia = abas.todas.filter((n) => n.dia === dia);
            return { dia, titulo: dataPorExtenso(dia), total: doDia.length, anotacoes: blocos(doDia) };
          }),
        }}
        secaoAtiva={secao}
        onMudarSecao={setSecao}
        diasDeEstudo={
          assunto
            ? diasDeEstudo(assunto, dicionario, registros, revisoes, contaveis).map((d) => ({ ...d, titulo: dataPorExtenso(d.dia) }))
            : []
        }
        onAbrirDiario={(dia) => navigate(`/cerebro?dia=${dia}`)}
        conceitos={
          assunto && (
            <>
              <ConceitosDoAssunto userId={userId} assuntoId={assunto.id} notaIds={contaveis.map((n) => n.id)} />
              <PainelCardsRelacionados userId={userId} alvo={{ tipo: 'assunto', assuntoTipo: tipo, id }} notas={contaveis} />
            </>
          )
        }
        navegacao={assunto && <NavegacaoDoAssunto assunto={assunto} dicionario={dicionario} />}
        apelidos={
          assunto && (
            <ApelidosDoAssunto
              apelidos={apelidos.map((a) => a.apelido)}
              valor={valor}
              onMudarValor={(v) => {
                setValor(v);
                setErro(null);
              }}
              onAdicionar={() => void adicionarApelido()}
              onRemover={(nome) => {
                const alvo = apelidos.find((a) => a.apelido === nome);
                if (!alvo) return;
                notas.editada.current = null;
                void excluirApelido(userId, alvo.id).catch(() => setErro('Não foi possível remover o apelido.'));
              }}
              salvando={salvando}
              erro={erro}
            />
          )
        }
      />
      {notas.dialogo}
    </>
  );
}
