// Liga o painel visual (Lovable) aos dados reais, ao texto e à voz.
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PainelAssistente, type EstadoAssistente, type ProximaAtividade } from './PainelAssistente';
import { useDitadoVoz } from '@/hooks/useDitadoVoz';
import { interpretarComando } from '@/lib/assistente/interpretarComando';
import { executarIntencao } from '@/services/assistente/executarIntencao';
import { calar, falar } from '@/lib/falar';
import { useVozOffline } from '@/hooks/useVozOffline';
import type { Opcao } from '@/lib/assistente/tipos';

const CHAVE_AVISO = 'rf_assistente_aviso_voz';
const CHAVE_MUDO = 'rf_assistente_mudo';

function ler(chave: string): boolean {
  try {
    return localStorage.getItem(chave) === '1';
  } catch {
    return false;
  }
}

function gravar(chave: string, valor: boolean) {
  try {
    localStorage.setItem(chave, valor ? '1' : '0');
  } catch {
    // vale só até fechar
  }
}

export function AssistenteConectado({ userId, onFechar }: { userId: string; onFechar: () => void }) {
  const [estado, setEstado] = useState<EstadoAssistente>('parado');
  const [transcricao, setTranscricao] = useState('');
  const [resposta, setResposta] = useState('');
  const [proximas, setProximas] = useState<ProximaAtividade[]>([]);
  const [mensagemErro, setMensagemErro] = useState('');
  const [valorTexto, setValorTexto] = useState('');
  const [mostrarAviso, setMostrarAviso] = useState(() => !ler(CHAVE_AVISO));
  const [offline, setOffline] = useState(() => !navigator.onLine);
  const pedidoRef = useRef(0); // descarta respostas de pedidos antigos
  const faladoRef = useRef('');
  const erroVozRef = useRef(false);
  const [opcoes, setOpcoes] = useState<Opcao[]>([]);
  const [mudo, setMudo] = useState(() => ler(CHAVE_MUDO));
  const mudoRef = useRef(mudo);
  const navegar = useNavigate();
  const offlineVoz = useVozOffline();

  const dizer = (texto: string) => {
    if (!mudoRef.current) falar(texto);
  };

  // Fechar o painel cala a fala
  useEffect(() => calar, []);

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
    setOpcoes([]);
  };

  const responder = async (frase: string) => {
    const pedido = ++pedidoRef.current;
    calar();
    limpar();
    setTranscricao(frase);
    setEstado('carregando-dados');
    try {
      const r = await executarIntencao(frase, userId);
      if (pedido !== pedidoRef.current) return;
      if (r.fechar) return onFechar();
      setProximas(r.proximas ?? []);
      setOpcoes(r.opcoes ?? []);
      setResposta(r.estado === 'respondendo' ? r.texto : '');
      setEstado(r.estado);
      dizer(r.texto);
      if (r.navegarPara) navegar(r.navegarPara);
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
    local: offlineVoz.ligada,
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
    calar();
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
      opcoes={opcoes}
      onOpcao={(id) => {
        const opcao = opcoes.find((o) => o.id === id);
        if (!opcao) return;
        calar();
        setOpcoes([]);
        setResposta(`Abrindo ${opcao.rotulo}.`);
        navegar(opcao.caminho);
      }}
      mudo={mudo}
      onAlternarSom={() => {
        mudoRef.current = !mudo;
        setMudo(!mudo);
        gravar(CHAVE_MUDO, !mudo);
        calar();
      }}
      vozOffline={offlineVoz.situacao}
      onVozOffline={offlineVoz.acionar}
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
        gravar(CHAVE_AVISO, true);
      }}
      onFechar={onFechar}
    />
  );
}
