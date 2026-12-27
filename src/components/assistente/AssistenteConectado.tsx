// Liga o painel visual (Lovable) aos dados reais, ao texto e à voz.
import { useEffect, useRef, useState } from 'react';
import { PainelAssistente, type EstadoAssistente, type ProximaAtividade } from './PainelAssistente';
import { useDitadoVoz } from '@/hooks/useDitadoVoz';
import { interpretarComando } from '@/lib/assistente/interpretarComando';
import { fraseDoResumo, nadaPendente } from '@/lib/assistente/frasesDoResumo';
import { carregarResumoDoDia } from '@/services/resumoDoDiaService';

const CHAVE_AVISO = 'rf_assistente_aviso_voz';

function avisoJaVisto(): boolean {
  try {
    return localStorage.getItem(CHAVE_AVISO) === '1';
  } catch {
    return false;
  }
}

export function AssistenteConectado({ userId, onFechar }: { userId: string; onFechar: () => void }) {
  const [estado, setEstado] = useState<EstadoAssistente>('parado');
  const [transcricao, setTranscricao] = useState('');
  const [resposta, setResposta] = useState('');
  const [proximas, setProximas] = useState<ProximaAtividade[]>([]);
  const [mensagemErro, setMensagemErro] = useState('');
  const [valorTexto, setValorTexto] = useState('');
  const [mostrarAviso, setMostrarAviso] = useState(() => !avisoJaVisto());
  const [offline, setOffline] = useState(() => !navigator.onLine);
  const pedidoRef = useRef(0); // descarta respostas de pedidos antigos
  const faladoRef = useRef('');
  const erroVozRef = useRef(false);

  useEffect(() => {
    const atualizar = () => setOffline(!navigator.onLine);
    window.addEventListener('online', atualizar);
    window.addEventListener('offline', atualizar);
    return () => {
      window.removeEventListener('online', atualizar);
      window.removeEventListener('offline', atualizar);
    };
  }, []);

  const limpar = () => {
    setResposta('');
    setProximas([]);
    setMensagemErro('');
  };

  const responder = async (frase: string) => {
    const pedido = ++pedidoRef.current;
    limpar();
    setTranscricao(frase);
    const intencao = interpretarComando(frase);
    if (intencao === 'cancelar') return onFechar();
    if (intencao === 'desconhecida') return setEstado('nao-entendido');
    if (intencao === 'ajuda') {
      setResposta('Por enquanto eu digo o resumo do seu dia e as tarefas de hoje.');
      return setEstado('respondendo');
    }
    setEstado('carregando-dados');
    try {
      const agora = new Date();
      const resumo = await carregarResumoDoDia(userId, agora);
      if (pedido !== pedidoRef.current) return;
      setProximas(resumo.proximas);
      if (nadaPendente(resumo)) return setEstado('nada-pendente');
      setResposta(fraseDoResumo(resumo, agora));
      setEstado('respondendo');
    } catch {
      if (pedido !== pedidoRef.current) return;
      setMensagemErro('Não consegui ler os dados deste computador. Tente de novo.');
      setEstado('erro');
    }
  };

  const falha = (mensagem: string) => {
    erroVozRef.current = true;
    setMensagemErro(mensagem);
    setEstado('erro');
  };

  const voz = useDitadoVoz({
    modo: 'comando',
    onTexto: ({ final, parcial }) => {
      faladoRef.current = final || parcial;
      setTranscricao(faladoRef.current);
    },
    onErro: falha,
    onFim: () => {
      if (erroVozRef.current) return;
      if (faladoRef.current) void responder(faladoRef.current);
      else falha('Não ouvi nada. Toque no microfone e fale de novo.');
    },
  });

  const microfone = () => {
    if (voz.ouvindo) return voz.parar();
    pedidoRef.current++;
    faladoRef.current = '';
    erroVozRef.current = false;
    limpar();
    setTranscricao('');
    setEstado('ouvindo');
    voz.iniciar();
  };

  const digitado = (frase: string) => {
    voz.abortar();
    setValorTexto('');
    if (frase.trim()) void responder(frase.trim());
  };

  return (
    <PainelAssistente
      estado={estado}
      transcricao={transcricao}
      resposta={resposta}
      proximas={proximas}
      offline={offline}
      mensagemErro={mensagemErro}
      mostrarAviso={mostrarAviso}
      valorTexto={valorTexto}
      onMudarTexto={setValorTexto}
      onEnviar={() => digitado(valorTexto)}
      onMicrofone={microfone}
      onExemplo={digitado}
      onFecharAviso={() => {
        setMostrarAviso(false);
        try {
          localStorage.setItem(CHAVE_AVISO, '1');
        } catch {
          // o aviso volta na próxima vez
        }
      }}
      onFechar={onFechar}
    />
  );
}
