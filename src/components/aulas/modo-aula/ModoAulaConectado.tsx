// Liga o painel visual (Lovable) ao microfone e às anotações. Usa só a voz do navegador.
import { useEffect, useRef, useState } from 'react';
import { AvisoPontuacao } from '@/components/assistente/AvisoPontuacao';
import { usePontuarComIA } from '@/lib/preferenciaPontuacao';
import { useDitadoVoz } from '@/hooks/useDitadoVoz';
import { useToast } from '@/hooks/useToast';
import { mensagemErroDitado } from '@/lib/ditadoVoz';
import { marcaDaAula, trechoNovo } from '@/lib/modoAula/trechoNovo';
import { resolverContexto, type PistasDeContexto } from '@/lib/notas/reconhecerAssuntos';
import { pontuarAnotacao, salvarAnotacao } from '@/services/notas/anotarPorVoz';
import { alterarNota, observarNotas } from '@/services/notas/notasRepositorio';
import type { StudyNote } from '@/services/notas/tipos';
import { PainelModoAula, type SituacaoModoAula } from './PainelModoAula';

const CHAVE_AVISO_IA = 'rf_assistente_aviso_ia';

function jaViuAviso(): boolean {
  try {
    return localStorage.getItem(CHAVE_AVISO_IA) === '1';
  } catch {
    return false;
  }
}

interface Props {
  userId: string;
  aulaId: string;
  titulo: string;
  pistas: PistasDeContexto;
  onFechar: () => void;
}

export function ModoAulaConectado({ userId, aulaId, titulo, pistas, onFechar }: Props) {
  const toast = useToast();
  const marca = marcaDaAula(aulaId);
  const [notas, setNotas] = useState<StudyNote[]>([]);
  const [parcial, setParcial] = useState('');
  const [bloqueado, setBloqueado] = useState(false);
  const [semInternet, setSemInternet] = useState(!navigator.onLine);
  const [erroAoSalvar, setErroAoSalvar] = useState(false);

  // Mesma preferência e mesmo aviso do assistente
  const [pontuarComIA, salvarPontuarComIA] = usePontuarComIA();
  const [avisoVisto, setAvisoVisto] = useState(() => jaViuAviso());
  const pontuarRef = useRef(false);
  pontuarRef.current = pontuarComIA && avisoVisto;

  const salvoRef = useRef('');
  const parcialRef = useRef('');
  const naoSalvosRef = useRef<string[]>([]);
  const filaRef = useRef<Promise<unknown>>(Promise.resolve());

  // Um salvamento por vez, para as anotações ficarem na ordem em que foram faladas
  const salvar = (bruto: string) => {
    filaRef.current = filaRef.current.then(async () => {
      try {
        const nota = await salvarAnotacao(userId, bruto, 'voz', async (dic) => resolverContexto(pistas, dic), [marca]);
        // Não espera a IA: a anotação já está salva como foi falada
        if (pontuarRef.current) void pontuarAnotacao(userId, nota.id, nota.texto);
      } catch {
        naoSalvosRef.current.push(bruto);
        setErroAoSalvar(true);
      }
    });
  };
  const salvarRef = useRef(salvar);
  salvarRef.current = salvar;

  const voz = useDitadoVoz({
    modo: 'continuo',
    semLimiteDeSilencio: true,
    onTexto: ({ final, parcial: provisorio }) => {
      const novo = trechoNovo(final, salvoRef.current);
      salvoRef.current = final;
      if (novo) salvarRef.current(novo);
      parcialRef.current = provisorio;
      setParcial(provisorio);
    },
    onErro: (mensagem) => {
      if (mensagem === mensagemErroDitado('not-allowed')) setBloqueado(true);
      else if (mensagem === mensagemErroDitado('network')) setSemInternet(true);
      else toast.error(mensagem);
    },
  });

  useEffect(() => {
    let vivo = true;
    let parar: (() => void) | undefined;
    observarNotas(userId, (todas) => {
      if (vivo) setNotas(todas.filter((n) => n.marcadores.includes(marca)).sort((a, b) => a.created_at.localeCompare(b.created_at)));
    })
      .then((fn) => (vivo ? (parar = fn) : fn()))
      .catch(() => toast.error('Não consegui carregar as anotações desta aula.'));
    return () => {
      vivo = false;
      parar?.();
    };
  }, [userId, marca]);

  useEffect(() => {
    const mudou = () => setSemInternet(!navigator.onLine);
    window.addEventListener('online', mudou);
    window.addEventListener('offline', mudou);
    return () => {
      window.removeEventListener('online', mudou);
      window.removeEventListener('offline', mudou);
    };
  }, []);

  // Fechou o painel ou trocou de aula no meio de uma frase: guarda o que já tinha sido reconhecido
  useEffect(
    () => () => {
      if (parcialRef.current.trim()) salvarRef.current(parcialRef.current);
      parcialRef.current = '';
    },
    [],
  );

  const fecharAviso = () => {
    try {
      localStorage.setItem(CHAVE_AVISO_IA, '1');
    } catch {
      // vale só até fechar
    }
    setAvisoVisto(true);
  };

  const comecar = () => {
    salvoRef.current = '';
    parcialRef.current = '';
    setParcial('');
    voz.iniciar();
  };

  const tentarDeNovo = () => {
    const pendentes = naoSalvosRef.current.splice(0);
    setErroAoSalvar(false);
    pendentes.forEach(salvar);
  };

  const mudar = (id: string, mudancas: Partial<StudyNote>) =>
    alterarNota(userId, id, mudancas).catch(() => toast.error('Não consegui alterar a anotação.'));

  const situacao: SituacaoModoAula = !voz.suportado
    ? 'sem_suporte'
    : bloqueado
      ? 'microfone_bloqueado'
      : erroAoSalvar
        ? 'erro_ao_salvar'
        : voz.ouvindo
          ? 'ouvindo'
          : semInternet
            ? 'sem_internet'
            : 'parado';

  return (
    <PainelModoAula
      aberto
      onFechar={onFechar}
      tituloDaAula={titulo}
      situacao={situacao}
      onComecar={comecar}
      onParar={voz.parar}
      trechoAtual={parcial}
      microfoneLigado={voz.ouvindo}
      aviso={
        pontuarComIA && !avisoVisto ? (
          <AvisoPontuacao
            onEntendi={fecharAviso}
            onDesligar={() => {
              salvarPontuarComIA(false);
              fecharAviso();
            }}
          />
        ) : null
      }
      anotacoes={notas.map((n) => ({
        id: n.id,
        horario: new Date(n.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
        texto: n.texto,
      }))}
      onEditarAnotacao={(id, texto) => void mudar(id, { texto })}
      onExcluirAnotacao={(id) => void mudar(id, { is_deleted: true })}
      onTentarSalvarDeNovo={tentarDeNovo}
    />
  );
}
