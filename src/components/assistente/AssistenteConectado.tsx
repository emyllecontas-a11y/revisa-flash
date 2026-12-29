// Liga o painel visual (Lovable) aos dados reais, ao texto e à voz.
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PainelAssistente, type EstadoAssistente, type ProximaAtividade } from './PainelAssistente';
import { useDitadoVoz } from '@/hooks/useDitadoVoz';
import { conteudoDaAnotacao, interpretarComando } from '@/lib/assistente/interpretarComando';
import { carregarAssuntos, executarIntencao } from '@/services/assistente/executarIntencao';
import { carregarResumoDoDia } from '@/services/resumoDoDiaService';
import { entenderComIA } from '@/services/assistente/entenderComIA';
import { entenderComContexto, lerAceiteVoz, recusar, type PedidoRico } from '@/services/assistente/entenderComContexto';
import { montarContextoDaTela } from '@/services/assistente/contextoDaTela';
import { ConfirmacaoRica } from './ConfirmacaoRica';
import { ConfirmacaoErro } from './ConfirmacaoErro';
import { ConfirmacaoErroQuestao } from './ConfirmacaoErroQuestao';
import { questaoNaTela, type QuestaoNaTela } from '@/services/assistente/questaoNaTela';
import { ConfirmacaoNota } from './ConfirmacaoNota';
import { ConfirmacaoLigacao } from './ConfirmacaoLigacao';
import { ehMotivoDeErro } from '@/services/assistente/intencoesV3';
import { calar, falar } from '@/lib/falar';
import type { Opcao } from '@/lib/assistente/tipos';
import { useContextoAtual } from '@/contexts/ContextoEstudoContext';
import { usePontuarComIA } from '@/lib/preferenciaPontuacao';
import { salvarAnotacao, type OrigemAnotacao } from '@/services/notas/anotarPorVoz';
import { AnotacaoDoAssistente, type AnotacaoCriada } from './AnotacaoDoAssistente';
import { AvisoPontuacao } from './AvisoPontuacao';
import { CartaoAnotacaoSalva } from './CartaoAnotacaoSalva';
import { PerguntaAnotacao } from './PerguntaAnotacao';
import { ReorganizarDisciplina, type PedidoDeReorganizacao } from './ReorganizarDisciplina';
import { useRecursosDesktop } from '@/hooks/useRecursosDesktop';
import { SeletorDeVoz } from './SeletorDeVoz';

const CHAVE_AVISO = 'rf_assistente_aviso_voz';
const CHAVE_MUDO = 'rf_assistente_mudo';
const CHAVE_AVISO_IA = 'rf_assistente_aviso_ia';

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

export function AssistenteConectado({
  userId,
  onFechar,
  pedidoMicrofone = 0,
}: {
  userId: string;
  onFechar: () => void;
  /** Muda a cada Alt+M. 0 = aberto pelo botão, sem ligar o microfone. */
  pedidoMicrofone?: number;
}) {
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
  const contexto = useContextoAtual(userId);
  const desktop = useRecursosDesktop();
  const [reorganizacao, setReorganizacao] = useState<{ n: number; pedido: PedidoDeReorganizacao } | null>(null);
  const [pontuarComIA, salvarPontuarComIA] = usePontuarComIA();
  const [avisoIAVisto, setAvisoIAVisto] = useState(() => ler(CHAVE_AVISO_IA));
  const [anotacao, setAnotacao] = useState<AnotacaoCriada | null>(null);
  const [falhaAoSalvar, setFalhaAoSalvar] = useState<{ texto: string; origem: OrigemAnotacao } | null>(null);
  const [perguntando, setPerguntando] = useState(false);
  const [rico, setRico] = useState<{ n: number; frase: string; pedido: PedidoRico; nota: string | null } | null>(null);
  const [erroDeQuestao, setErroDeQuestao] = useState<{ n: number; frase: string; questao: QuestaoNaTela } | null>(null);
  const perguntandoRef = useRef(false);
  const perguntar = (valor: boolean) => {
    perguntandoRef.current = valor;
    setPerguntando(valor);
  };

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
    setAnotacao(null);
    setFalhaAoSalvar(null);
    setReorganizacao(null);
    setRico(null);
    setErroDeQuestao(null);
  };

  const anotar = async (texto: string, origem: OrigemAnotacao) => {
    // Cada anotação pedida é gravada, mesmo que outro pedido venha em seguida
    const pedido = ++pedidoRef.current;
    calar();
    limpar();
    perguntar(false);
    setEstado('entendendo');
    try {
      const nota = await salvarAnotacao(userId, texto, origem, contexto.capturar);
      if (pedido !== pedidoRef.current) return;
      setAnotacao(nota);
      setEstado('parado');
      dizer('Anotação salva.');
    } catch {
      if (pedido !== pedidoRef.current) return;
      setFalhaAoSalvar({ texto, origem });
      setEstado('parado');
    }
  };

  const responder = async (frase: string, origem: OrigemAnotacao = 'digitado') => {
    // Questão respondida na tela: "errei ..." já vem preenchido (sem IA)
    const questao = questaoNaTela();
    if (!perguntandoRef.current && questao && ehMotivoDeErro(frase)) {
      const n = ++pedidoRef.current;
      calar();
      limpar();
      setTranscricao(frase);
      setErroDeQuestao({ n, frase, questao });
      setEstado('parado');
      dizer('Confira na tela.');
      return;
    }
    // Com o estendido ligado, "errei ..." abre o cartão do erro (sem IA e sem gravar nada)
    if (!perguntandoRef.current && ehMotivoDeErro(frase) && lerAceiteVoz(userId).length) {
      const n = ++pedidoRef.current;
      calar();
      limpar();
      setTranscricao(frase);
      setRico({ n, frase, pedido: { intencao: 'motivo_erro', conceito: null, justificativa: null }, nota: null });
      setEstado('parado');
      dizer('Confira na tela.');
      return;
    }
    const conteudo = conteudoDaAnotacao(frase);
    if (perguntandoRef.current) {
      if (interpretarComando(frase) === 'cancelar') return cancelarPergunta();
      setTranscricao(frase);
      // Esperando o conteúdo: tudo o que vier é a anotação
      if (conteudo !== '') return anotar(conteudo ?? frase, origem);
    } else if (conteudo) {
      setTranscricao(frase);
      return anotar(conteudo, origem);
    }
    if (conteudo === '') {
      pedidoRef.current++;
      calar();
      limpar();
      setTranscricao(frase);
      setEstado('parado');
      perguntar(true);
      // Não é falado em voz alta para o microfone não ouvir a própria pergunta
      if (origem === 'voz') escutar();
      return;
    }

    const pedido = ++pedidoRef.current;
    calar();
    limpar();
    setTranscricao(frase);
    setEstado('carregando-dados');
    try {
      let achado: PedidoRico | null = null;
      // Só chega à IA o que os comandos fixos não reconheceram
      const r = await executarIntencao(frase, userId, {
        resumo: carregarResumoDoDia,
        assuntos: carregarAssuntos,
        entender: async (dita) => {
          const tela = contexto.pistas();
          const p = await entenderComContexto(userId, dita, montarContextoDaTela(window.location.pathname, {
            disciplina: tela?.disciplinaNome,
            topico: tela?.topicoNome,
            subtopico: tela?.subtopicoNome,
            aula: {},
          }));
          if (p && 'intencao' in p) {
            achado = p;
            return null;
          }
          return p ?? entenderComIA(dita);
        },
      });
      if (pedido !== pedidoRef.current) return;
      const estendido = achado as PedidoRico | null;
      if (estendido) {
        const ficha = window.location.pathname.match(/^\/cerebro\/nota\/([^/]+)/)?.[1] ?? null;
        setRico({ n: pedido, frase, pedido: estendido, nota: ficha });
        setEstado('parado');
        dizer(estendido.intencao === 'anexar_a_nota' ? 'Veja o texto antes de anexar.' : 'Confira na tela.');
        return;
      }
      if (r.fechar) return onFechar();
      setProximas(r.proximas ?? []);
      setOpcoes(r.opcoes ?? []);
      const texto = r.reorganizar && !desktop ? 'Reorganizar o cronograma só está disponível no computador.' : r.texto;
      if (r.reorganizar && desktop) setReorganizacao({ n: pedido, pedido: r.reorganizar });
      setResposta(r.estado === 'respondendo' ? texto : '');
      setEstado(r.estado);
      dizer(texto);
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
    onTexto: ({ final, parcial }) => {
      faladoRef.current = final || parcial;
      setTranscricao(faladoRef.current);
    },
    onErro: falha,
    onFim: () => {
      if (erroVozRef.current) return;
      if (faladoRef.current) void responder(faladoRef.current, 'voz');
      else if (perguntandoRef.current) setEstado('parado'); // a pergunta continua: dá para digitar
      else falha('Não ouvi nada. Toque no microfone e fale de novo.');
    },
  });

  const escutar = () => {
    calar();
    pedidoRef.current++;
    faladoRef.current = '';
    erroVozRef.current = false;
    limpar();
    setTranscricao('');
    setEstado('ouvindo');
    voz.iniciar();
  };

  const microfone = () => (voz.ouvindo ? voz.parar() : escutar());

  const microfoneRef = useRef(microfone);
  useEffect(() => {
    microfoneRef.current = microfone;
  });
  useEffect(() => {
    if (pedidoMicrofone > 0) microfoneRef.current();
  }, [pedidoMicrofone]);

  // Teclado: ao abrir, o cursor vai para o campo; ao fechar, volta para onde estava
  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null;
    document.querySelector<HTMLInputElement>('#painel-assistente input')?.focus();
    return () => {
      if (anterior?.isConnected && document.activeElement === document.body) anterior.focus();
    };
  }, []);

  const cancelarPergunta = () => {
    voz.abortar();
    pedidoRef.current++;
    perguntar(false);
    limpar();
    setTranscricao('');
    setEstado('parado');
  };

  const digitado = (frase: string) => {
    voz.abortar();
    setValorTexto('');
    if (frase.trim()) void responder(frase.trim());
  };

  const areaDaAnotacao = perguntando ? (
    <PerguntaAnotacao modo={voz.ouvindo ? 'ouvindo' : 'digitando'} onCancelar={cancelarPergunta} />
  ) : falhaAoSalvar ? (
    <CartaoAnotacaoSalva
      estado="erro"
      texto={falhaAoSalvar.texto}
      mensagemErro="O texto continua aqui. Copie antes de fechar."
      onTentarDeNovo={() => void anotar(falhaAoSalvar.texto, falhaAoSalvar.origem)}
    />
  ) : anotacao ? (
    <>
      {anotacao.origem === 'voz' && pontuarComIA && !avisoIAVisto && (
        <AvisoPontuacao
          onEntendi={() => {
            gravar(CHAVE_AVISO_IA, true);
            setAvisoIAVisto(true);
          }}
          onDesligar={() => {
            salvarPontuarComIA(false);
            gravar(CHAVE_AVISO_IA, true);
            setAvisoIAVisto(true);
          }}
        />
      )}
      <AnotacaoDoAssistente
        key={anotacao.id}
        userId={userId}
        anotacao={anotacao}
        // Nada vai para o Gemini antes de a pessoa ver o aviso
        pontuar={anotacao.origem === 'voz' && pontuarComIA && avisoIAVisto}
      />
    </>
  ) : erroDeQuestao ? (
    <ConfirmacaoErroQuestao
      key={erroDeQuestao.n}
      userId={userId}
      frase={erroDeQuestao.frase}
      questao={erroDeQuestao.questao}
      onDescartar={() => setErroDeQuestao(null)}
    />
  ) : rico?.pedido.intencao === 'motivo_erro' ? (
    <ConfirmacaoErro
      key={rico.n}
      userId={userId}
      frase={rico.frase}
      conceito={rico.pedido.conceito}
      onDescartar={() => {
        recusar(userId, rico.frase);
        setRico(null);
      }}
    />
  ) : rico?.pedido.intencao === 'criar_nota_conceito' || rico?.pedido.intencao === 'abrir_nota_existente' ? (
    <ConfirmacaoNota
      key={rico.n}
      userId={userId}
      intencao={rico.pedido.intencao}
      conceito={rico.pedido.conceito}
      podeAbrir={desktop}
      onCriar={(texto) => salvarAnotacao(userId, texto, 'digitado', contexto.capturar)}
      onAbrir={(id) => navegar(`/cerebro/nota/${id}`)}
      onDescartar={() => {
        recusar(userId, rico.frase);
        setRico(null);
      }}
    />
  ) : rico?.pedido.intencao === 'ligar_notas' ? (
    <ConfirmacaoLigacao
      key={rico.n}
      userId={userId}
      conceito={rico.pedido.conceito}
      notaAberta={rico.nota}
      onDescartar={() => {
        recusar(userId, rico.frase);
        setRico(null);
      }}
    />
  ) : rico ? (
    <ConfirmacaoRica
      key={rico.n}
      userId={userId}
      frase={rico.frase}
      pedido={rico.pedido}
      notaAberta={rico.nota}
      onNovaDuvida={(texto) => salvarAnotacao(userId, texto, 'digitado', contexto.capturar, ['duvida'])}
      onDescartar={() => setRico(null)}
    />
  ) : reorganizacao ? (
    <ReorganizarDisciplina key={reorganizacao.n} userId={userId} pedido={reorganizacao.pedido} />
  ) : undefined;

  return (
    <PainelAssistente
      anotacao={areaDaAnotacao}
      perguntandoAnotacao={perguntando}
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
      controleDeVoz={desktop ? <SeletorDeVoz /> : undefined}
      onAlternarSom={() => {
        mudoRef.current = !mudo;
        setMudo(!mudo);
        gravar(CHAVE_MUDO, !mudo);
        calar();
      }}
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
