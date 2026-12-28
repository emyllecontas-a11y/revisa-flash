import { useCallback, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { AppShell } from '@/components/app-shell';
import { DiarioView, type SincronizacaoDiario } from '@/components/cerebro/DiarioView';
import { useAppUser } from '@/contexts/UserContext';
import { FiltrosDeMarcador } from '@/components/cerebro/FiltrosDeMarcador';
import { contarMarcadores, passaNoFiltro, type Marcador } from '@/lib/notas/marcadores';
import { useNotasDoDia } from '@/components/cerebro/useNotasDoDia';
import { useRecursosDesktop } from '@/hooks/useRecursosDesktop';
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
  const [erro, setErro] = useState<string | null>(null);
  const [cheio, setCheio] = useState(false);
  const [busca, setBusca] = useState('');
  const [excluida, setExcluida] = useState<string | null>(null);
  const [filtros, setFiltros] = useState<Marcador[]>([]);
  const [concluidas, setConcluidas] = useState(false);

  const falhou = useCallback((e: unknown) => {
    if (/quota/i.test(String((e as Error)?.name) + String((e as Error)?.message))) setCheio(true);
    else setErro('Não foi possível salvar. Copie o texto antes de sair.');
  }, []);

  const notas = useNotasDoDia(userId, dia, falhou, setExcluida, () => {
    setBusca('');
    setFiltros([]);
  });
  const termo = busca.trim().toLocaleLowerCase('pt-BR');

  const mudarDia = (passo: number) => {
    const d = parseLocalDate(dia);
    irPara(localDateStr(new Date(d.getFullYear(), d.getMonth(), d.getDate() + passo)));
  };

  const blocos = notas.blocos(
    (n) => n.texto.toLocaleLowerCase('pt-BR').includes(termo) && passaNoFiltro(n, filtros, concluidas),
  );

  return (
    <>
    <DiarioView
      filtros={
        <>
        <Link to="/cerebro/mapa" className="inline-block text-sm font-medium text-primary hover:underline">
          Ver mapa das conexões
        </Link>
        <FiltrosDeMarcador
          selecionados={filtros}
          contagens={contarMarcadores(notas.lista, concluidas)}
          mostrarConcluidas={concluidas}
          onAlternar={(m) => setFiltros((f) => (f.includes(m) ? f.filter((x) => x !== m) : [...f, m]))}
          onTodas={() => setFiltros([])}
          onMostrarConcluidas={setConcluidas}
        />
        </>
      }
      semResultadoDoFiltro={filtros.length > 0 && notas.lista.length > 0 && blocos.length === 0}
      dia={dia}
      tituloData={parseLocalDate(dia).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
      busca={busca}
      sincronizacao={notas.sincronizacao}
      carregando={notas.carregando}
      erro={notas.erroDeCarga}
      armazenamentoCheio={cheio}
      avisoPendente={notas.avisoPendente}
      excluida={excluida !== null}
      onBusca={setBusca}
      onDiaAnterior={() => mudarDia(-1)}
      onDiaSeguinte={() => mudarDia(1)}
      onHoje={() => irPara(localDateStr())}
      onNovoBloco={() => void notas.criar()}
      onDesfazer={() => {
        if (excluida) notas.desfazer(excluida);
        setExcluida(null);
      }}
    >
      {!notas.erroDeCarga && erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
      {blocos}
    </DiarioView>
    {notas.dialogo}
    </>
  );
}
