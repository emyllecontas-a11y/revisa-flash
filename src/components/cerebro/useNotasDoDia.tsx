// Blocos de um dia (diário e gaveta) ou de todos os dias (página do assunto, com `assunto`).
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useErrors } from '@/contexts/ErrorContext';
import { alternarMarcador, assuntoDaNota, type Marcador } from '@/lib/notas/marcadores';
import { enviarAoCaderno } from '@/services/notas/enviarAoCaderno';
import { useContextoAtual } from '@/contexts/ContextoEstudoContext';
import { atualizarVinculos, chaveVinculo, reconhecer, type Assunto } from '@/lib/notas/reconhecerAssuntos';
import { observarDicionario } from '@/services/notas/dicionarioDeAssuntos';
import { alterarNota, alterarVinculos, criarNota, lerNota, observarDia, observarNotas, proximaOrdem, type Mudancas } from '@/services/notas/notasRepositorio';
import { agendarSync, lerEstadoSync, ouvirEstadoSync } from '@/services/notas/notasSync';
import type { StudyNote } from '@/services/notas/tipos';
import { localDateStr } from '@/utils/date';
import { BlocoDoDiario } from './BlocoDoDiario';
import { ChipsDeVinculo } from './ChipsDeVinculo';
import { BotoesDeMarcador } from './BotoesDeMarcador';
import { ConflitoVersoes } from './ConflitoVersoes';
import { EnviarAoCadernoDialog } from './EnviarAoCadernoDialog';
import { SeletorDeAssunto } from './SeletorDeAssunto';

export function useNotasDoDia(userId: string, dia: string, aoFalhar: (e: unknown) => void, aoExcluir: (id: string) => void, aoCriar?: () => void, daPagina?: { tipo: Assunto['tipo']; id: string }) {
  const todosOsDias = !!daPagina;
  const [notas, setNotas] = useState<StudyNote[] | null>(null);
  const [dicionario, setDicionario] = useState<Assunto[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [focar, setFocar] = useState<string | null>(null);
  const sync = useSyncExternalStore(ouvirEstadoSync, lerEstadoSync);
  const navigate = useNavigate();
  const contexto = useContextoAtual(userId);
  const criando = useRef(false);
  const { addError } = useErrors();
  const [paraCaderno, setParaCaderno] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erroDeEnvio, setErroDeEnvio] = useState<string>();
  const dic = useRef<Assunto[] | null>(null);
  const falhar = useRef(aoFalhar);
  falhar.current = aoFalhar;

  useEffect(() => {
    let vivo = true;
    const parar: (() => void)[] = [];
    const guardar = (fn: () => void) => (vivo ? parar.push(fn) : fn());
    const receber = (n: StudyNote[]) => vivo && setNotas(n);
    const observando = todosOsDias
      ? observarNotas(userId, (n) =>
          receber([...n].sort((a, b) => b.dia.localeCompare(a.dia) || a.ordem - b.ordem || a.created_at.localeCompare(b.created_at))),
        )
      : observarDia(userId, dia, receber);
    observando
      .then(guardar)
      .catch(() => vivo && setErro('O banco deste computador não abriu. Recarregue a página.'));
    observarDicionario(userId, (d) => {
      dic.current = d;
      if (vivo) setDicionario(d);
    }).then(guardar).catch(() => {}); // sem catálogo, as notas continuam funcionando
    agendarSync(userId, 0);
    return () => {
      vivo = false;
      parar.forEach((fn) => fn());
    };
  }, [userId, dia, todosOsDias]);

  const falhou = useCallback((e: unknown) => falhar.current(e), []);
  const alterar = useCallback(
    (id: string, mudancas: Mudancas) => alterarNota(userId, id, mudancas).catch(falhou),
    [userId, falhou],
  );
  const reprocessar = useCallback(
    (id: string) => {
      const d = dic.current;
      if (!d) return Promise.resolve();
      return alterarVinculos(userId, id, (n) => ({
        vinculos: atualizarVinculos(n.vinculos, n.texto, d, n.vinculos_rejeitados),
      })).catch(falhou);
    },
    [userId, falhou],
  );

  // Ao abrir o dia e quando o catálogo muda (só grava o que mudou)
  const carregado = notas !== null;
  const lista = notas ?? [];
  const listaRef = useRef(lista);
  listaRef.current = lista;
  useEffect(() => {
    if (!carregado || !dicionario) return;
    listaRef.current.forEach((n) => void reprocessar(n.id));
  }, [carregado, dicionario, reprocessar]);

  // Última nota em que se digitou (a página do assunto não a esconde no meio da edição)
  const editada = useRef<string | null>(null);
  const salvar = async (id: string, texto: string) => {
    editada.current = id;
    await alterar(id, { texto });
    await reprocessar(id);
  };

  const criar = async (depoisDe?: string) => {
    if (criando.current) return;
    criando.current = true;
    aoCriar?.();
    try {
      // Na página do assunto, a nota nasce hoje e já ligada a ele
      if (daPagina) {
        const vinculo = { tipo: daPagina.tipo, alvo_id: daPagina.id, origem: 'manual' as const, sugestao: false };
        setFocar(await criarNota(userId, dia, await proximaOrdem(userId, dia), [vinculo]));
        return;
      }
      const atual = listaRef.current;
      const i = atual.findIndex((n) => n.id === depoisDe);
      const antes = i >= 0 ? atual[i] : atual[atual.length - 1];
      const proxima = i >= 0 ? atual[i + 1] : undefined;
      const ordem = proxima ? (antes.ordem + proxima.ordem) / 2 : (antes?.ordem ?? 0) + 1;
      // O contexto é do momento: não vale para blocos criados em outro dia
      const ctx = dic.current && dia === localDateStr() ? await contexto.capturar(dic.current) : null;
      const vinculos = dic.current ? reconhecer('', dic.current, ctx) : [];
      setFocar(await criarNota(userId, dia, ordem, vinculos));
    } catch (e) {
      falhou(e);
    } finally {
      criando.current = false;
    }
  };

  const excluir = (id: string) => {
    const i = listaRef.current.findIndex((n) => n.id === id);
    setFocar(listaRef.current[i - 1]?.id ?? null);
    aoExcluir(id);
    void alterar(id, { is_deleted: true });
  };

  const assuntos = new Map((dicionario ?? []).map((a) => [`${a.tipo}:${a.id}`, a]));
  const opcoes = (dicionario ?? []).map((a) => {
    const disciplina = assuntos.get(`disciplina:${a.disciplinaId}`)?.nome;
    const topico = a.topicoId ? assuntos.get(`topico:${a.topicoId}`)?.nome : undefined;
    return {
      id: `${a.tipo}:${a.id}`, nome: a.nome, tipo: a.tipo,
      caminho: a.tipo === 'disciplina' ? '' : [disciplina, topico].filter(Boolean).join(' › '),
    };
  });

  const abrir = (chave: string) => {
    const a = assuntos.get(chave);
    if (!a) return;
    navigate(`/cerebro/assunto/${a.tipo}/${a.id}`);
  };

  const chips = (nota: StudyNote) => {
    const mudar = (fn: (n: StudyNote) => Partial<Pick<StudyNote, 'vinculos' | 'vinculos_rejeitados'>>) =>
      void alterarVinculos(userId, nota.id, fn).catch(falhou);
    const visiveis = nota.vinculos.flatMap((v) => {
      const a = assuntos.get(chaveVinculo(v));
      return a ? [{ id: chaveVinculo(v), nome: a.nome, tipo: v.tipo, origem: v.origem, sugestao: v.sugestao }] : [];
    });
    return (
      <ChipsDeVinculo
        vinculos={visiveis}
        onAbrir={abrir}
        onRemover={(chave) =>
          mudar((n) => ({
            vinculos: n.vinculos.filter((v) => chaveVinculo(v) !== chave),
            vinculos_rejeitados: [...new Set([...n.vinculos_rejeitados, chave])],
          }))
        }
        onAceitar={(chave) =>
          mudar((n) => ({
            vinculos: n.vinculos.map((v) => (chaveVinculo(v) === chave ? { ...v, origem: 'manual', sugestao: false } : v)),
          }))
        }
        adicionar={
          <SeletorDeAssunto
            opcoes={opcoes}
            carregando={dicionario === null}
            desabilitado={false}
            onEscolher={(chave) => {
              const a = assuntos.get(chave);
              if (!a) return;
              mudar((n) => ({
                vinculos: [
                  ...n.vinculos.filter((v) => chaveVinculo(v) !== chave),
                  { tipo: a.tipo, alvo_id: a.id, origem: 'manual', sugestao: false },
                ],
                vinculos_rejeitados: n.vinculos_rejeitados.filter((r) => r !== chave),
              }));
            }}
          />
        }
      />
    );
  };

  const marcadores = (nota: StudyNote) => (
    <BotoesDeMarcador
      ativos={nota.marcadores as Marcador[]}
      onAlternar={(m) => void alterar(nota.id, (n) => alternarMarcador(n, m))}
      duvidaResolvida={!!nota.duvida_resolvida_em}
      onResolverDuvida={() => void alterar(nota.id, { duvida_resolvida_em: new Date().toISOString() })}
      onReabrirDuvida={() => void alterar(nota.id, { duvida_resolvida_em: null })}
      noCaderno={!!nota.erro_id}
      onEnviarAoCaderno={() => {
        setErroDeEnvio(undefined);
        setParaCaderno(nota.id);
      }}
      prazo={nota.tarefa_prazo}
      onPrazo={(prazo) => void alterar(nota.id, { tarefa_prazo: prazo })}
      tarefaFeita={!!nota.tarefa_feita_em}
      onAlternarFeita={() =>
        void alterar(nota.id, (n) => ({ tarefa_feita_em: n.tarefa_feita_em ? null : new Date().toISOString() }))
      }
    />
  );

  const notaDoDialogo = lista.find((n) => n.id === paraCaderno);
  const assunto = notaDoDialogo ? assuntoDaNota(notaDoDialogo, dicionario ?? []) : {};
  const dialogo = (
    <EnviarAoCadernoDialog
      aberto={!!notaDoDialogo}
      perguntaInicial={notaDoDialogo?.texto ?? ''}
      disciplina={assunto.disciplina}
      topico={assunto.topico}
      salvando={enviando}
      erro={erroDeEnvio}
      onCancelar={() => setParaCaderno(null)}
      onEnviar={async (dados) => {
        if (!paraCaderno) return;
        if (!dados.pergunta.trim()) return setErroDeEnvio('Preencha a pergunta.');
        setEnviando(true);
        setErroDeEnvio(undefined);
        try {
          await enviarAoCaderno(
            paraCaderno,
            { ...dados, disciplinaId: assunto.disciplinaId, topico: assunto.topico },
            {
              ler: (id) => lerNota(userId, id),
              criarErro: addError,
              marcar: (id, erroId) => alterarNota(userId, id, { erro_id: erroId }),
            },
          );
          setParaCaderno(null);
          toast.success('Enviado ao Caderno de Erros');
        } catch {
          setErroDeEnvio('Não foi possível enviar. Tente de novo.');
        } finally {
          setEnviando(false);
        }
      }}
    />
  );

  /** Lista de elementos (e não um componente) para as telas saberem se está vazia. */
  const blocos = (mostrar: (n: StudyNote) => boolean = () => true) => {
    // Uma cópia em conflito aparece junto do original, no lugar dele
    const conflitos = new Map<string, StudyNote>();
    for (const n of lista) {
      if (n.conflito_de && !conflitos.has(n.conflito_de) && lista.some((o) => o.id === n.conflito_de)) conflitos.set(n.conflito_de, n);
    }
    const emConflito = new Set([...conflitos.values()].map((c) => c.id));
    return lista.filter((n) => !emConflito.has(n.id) && mostrar(n)).map((nota) => {
      const copia = conflitos.get(nota.id);
      if (copia) {
        return (
          <ConflitoVersoes
            key={nota.id}
            textoLocal={copia.texto}
            textoRemoto={nota.texto}
            onManterLocal={async () => {
              await salvar(nota.id, copia.texto);
              await alterar(copia.id, { is_deleted: true });
            }}
            onManterRemota={() => void alterar(copia.id, { is_deleted: true })}
            onManterDuas={() => void alterar(copia.id, { conflito_de: null })}
          />
        );
      }
      return (
        <BlocoDoDiario
          key={nota.id}
          nota={nota}
          focar={focar === nota.id}
          aoFocar={() => setFocar(null)}
          salvar={(texto) => salvar(nota.id, texto)}
          criarDepois={() => void criar(nota.id)}
          excluir={() => excluir(nota.id)}
          vinculos={chips(nota)}
          marcadores={marcadores(nota)}
        />
      );
    });
  };

  const pendente = lista.some((n) => n.pendente);
  const sincronizacao: 'local' | 'sincronizando' | 'sincronizado' | 'pendente' =
    sync === 'sincronizando' ? 'sincronizando'
    : pendente ? (sync === 'falhou' ? 'pendente' : 'local')
    : sync === 'ok' ? 'sincronizado' : 'local';

  const desfazer = (id: string) => void alterar(id, { is_deleted: false });

  return {
    carregando: notas === null && !erro,
    erroDeCarga: notas === null ? erro : null,
    sincronizacao,
    avisoPendente: pendente && sync === 'falhou',
    blocos,
    chips,
    marcadores,
    reprocessar,
    lista,
    dicionario,
    editada,
    dialogo,
    criar,
    desfazer,
    avisarExclusao: (id: string) => toast('Anotação excluída', { action: { label: 'Desfazer', onClick: () => desfazer(id) } }),
  };
}
