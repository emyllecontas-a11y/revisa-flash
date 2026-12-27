import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { AppShell } from '@/components/app-shell';
import { DiarioView, type SincronizacaoDiario } from '@/components/cerebro/DiarioView';
import { ConflitoVersoes } from '@/components/cerebro/ConflitoVersoes';
import { BlocoDoDiario } from '@/components/cerebro/BlocoDoDiario';
import { useAppUser } from '@/contexts/UserContext';
import { useRecursosDesktop } from '@/hooks/useRecursosDesktop';
import { alterarNota, criarNota, observarDia } from '@/services/notas/notasRepositorio';
import { agendarSync, lerEstadoSync, ouvirEstadoSync } from '@/services/notas/notasSync';
import type { StudyNote } from '@/services/notas/tipos';
import { localDateStr, parseLocalDate } from '@/utils/date';

export default function CerebroPage() {
  const desktop = useRecursosDesktop();
  const { user } = useAppUser();
  const [params, setParams] = useSearchParams();
  if (!desktop) return <Navigate to="/" replace />;
  const pedido = params.get('dia') ?? '';
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(pedido) ? pedido : localDateStr();
  return (
    <AppShell breadcrumb="Meu Segundo Cérebro">
      {user?.id && <Diario key={`${user.id}|${dia}`} userId={user.id} dia={dia} irPara={(d) => setParams({ dia: d })} />}
    </AppShell>
  );
}

function Diario({ userId, dia, irPara }: { userId: string; dia: string; irPara: (dia: string) => void }) {
  const [notas, setNotas] = useState<StudyNote[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [cheio, setCheio] = useState(false);
  const [busca, setBusca] = useState('');
  const [excluida, setExcluida] = useState<string | null>(null);
  const [focar, setFocar] = useState<string | null>(null);
  const sync = useSyncExternalStore(ouvirEstadoSync, lerEstadoSync);
  const criando = useRef(false);

  useEffect(() => {
    let parar = () => {};
    let vivo = true;
    observarDia(userId, dia, (n) => vivo && setNotas(n))
      .then((fn) => (vivo ? (parar = fn) : fn()))
      .catch(() => vivo && setErro('O banco deste computador não abriu. Recarregue a página.'));
    agendarSync(userId, 0);
    return () => {
      vivo = false;
      parar();
    };
  }, [userId, dia]);

  const falhou = useCallback((e: unknown) => {
    if (/quota/i.test(String((e as Error)?.name) + String((e as Error)?.message))) setCheio(true);
    else setErro('Não foi possível salvar. Copie o texto antes de sair.');
  }, []);

  const lista = notas ?? [];
  const criar = async (depoisDe?: string) => {
    if (criando.current) return;
    criando.current = true;
    try {
      const i = lista.findIndex((n) => n.id === depoisDe);
      const antes = i >= 0 ? lista[i] : lista[lista.length - 1];
      const proxima = i >= 0 ? lista[i + 1] : undefined;
      const ordem = proxima ? (antes.ordem + proxima.ordem) / 2 : (antes?.ordem ?? 0) + 1;
      setBusca('');
      setFocar(await criarNota(userId, dia, ordem));
    } catch (e) {
      falhou(e);
    } finally {
      criando.current = false;
    }
  };

  const alterar = (id: string, mudancas: Partial<StudyNote>) => alterarNota(userId, id, mudancas).catch(falhou);

  const excluir = (id: string) => {
    const i = lista.findIndex((n) => n.id === id);
    setFocar(lista[i - 1]?.id ?? null);
    setExcluida(id);
    void alterar(id, { is_deleted: true });
  };

  const mudarDia = (passo: number) => {
    const d = parseLocalDate(dia);
    irPara(localDateStr(new Date(d.getFullYear(), d.getMonth(), d.getDate() + passo)));
  };

  const pendente = lista.some((n) => n.pendente);
  const sincronizacao: SincronizacaoDiario =
    sync === 'sincronizando' ? 'sincronizando'
    : pendente ? (sync === 'falhou' ? 'pendente' : 'local')
    : sync === 'ok' ? 'sincronizado' : 'local';

  // Uma cópia em conflito aparece junto do original, no lugar dele
  const conflitos = new Map<string, StudyNote>();
  for (const n of lista) {
    if (n.conflito_de && !conflitos.has(n.conflito_de) && lista.some((o) => o.id === n.conflito_de)) conflitos.set(n.conflito_de, n);
  }
  const emConflito = new Set([...conflitos.values()].map((c) => c.id));
  const termo = busca.trim().toLocaleLowerCase('pt-BR');
  const visiveis = lista.filter((n) => !emConflito.has(n.id) && n.texto.toLocaleLowerCase('pt-BR').includes(termo));

  return (
    <DiarioView
      dia={dia}
      tituloData={parseLocalDate(dia).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
      busca={busca}
      sincronizacao={sincronizacao}
      carregando={notas === null && !erro}
      erro={notas === null ? erro : null}
      armazenamentoCheio={cheio}
      avisoPendente={pendente && sync === 'falhou'}
      excluida={excluida !== null}
      onBusca={setBusca}
      onDiaAnterior={() => mudarDia(-1)}
      onDiaSeguinte={() => mudarDia(1)}
      onHoje={() => irPara(localDateStr())}
      onNovoBloco={() => void criar()}
      onDesfazer={() => {
        if (excluida) void alterar(excluida, { is_deleted: false });
        setExcluida(null);
      }}
    >
      {notas !== null && erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
      {visiveis.map((nota) => {
        const copia = conflitos.get(nota.id);
        if (copia) {
          return (
            <ConflitoVersoes
              key={nota.id}
              textoLocal={copia.texto}
              textoRemoto={nota.texto}
              onManterLocal={async () => {
                await alterar(nota.id, { texto: copia.texto });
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
            salvar={(texto) => alterar(nota.id, { texto })}
            criarDepois={() => void criar(nota.id)}
            excluir={() => excluir(nota.id)}
          />
        );
      })}
    </DiarioView>
  );
}
