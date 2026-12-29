// Liga o painel visual (Lovable) ao microfone e às anotações. Usa só a voz do navegador.
import { useEffect, useRef, useState } from 'react';
import { AvisoPontuacao } from '@/components/assistente/AvisoPontuacao';
import { usePontuarComIA } from '@/lib/preferenciaPontuacao';
import { useDitadoVoz } from '@/hooks/useDitadoVoz';
import { ehAtalhoDoMicrofone } from '@/lib/assistente/atalhos';
import { useToast } from '@/hooks/useToast';
import { mensagemErroDitado } from '@/lib/ditadoVoz';
import { criarBlocoDeFala } from '@/lib/modoAula/blocoDeFala';
import { marcaDaAula, trechoNovo } from '@/lib/modoAula/trechoNovo';
import { resolverContexto, type PistasDeContexto } from '@/lib/notas/reconhecerAssuntos';
import { montarContextoDaTela } from '@/services/assistente/contextoDaTela';
import { lerAceiteVoz } from '@/services/assistente/entenderComContexto';
import { criarEsperaDePausa, interpretarNaAula } from '@/services/assistente/modoAssistenteAula';
import { acrescentarNaAnotacao, pontuarAnotacao, salvarAnotacao } from '@/services/notas/anotarPorVoz';
import { alterarNota, lerNota, observarNotas } from '@/services/notas/notasRepositorio';
import type { StudyNote } from '@/services/notas/tipos';
import { CartaoAssistenteAula, type CartaoDaAula } from './CartaoAssistenteAula';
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
  horizontal?: boolean;
  obterVideo?: () => HTMLVideoElement | null;
}

export function ModoAulaConectado({ userId, aulaId, titulo, pistas, onFechar, horizontal, obterVideo }: Props) {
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
  // Falas seguidas viram uma anotação só; a pontuação roda quando ela termina
  const [bloco] = useState(() =>
    criarBlocoDeFala({
      criar: async (bruto) =>
        (await salvarAnotacao(userId, bruto, 'voz', async (dic) => resolverContexto(pistas, dic), [marca])).id,
      acrescentar: (id, bruto) =>
        acrescentarNaAnotacao(userId, id, bruto, async (dic) => resolverContexto(pistas, dic)),
      encerrar: (id) => {
        if (!pontuarRef.current) return;
        void lerNota(userId, id).then((n) => n && pontuarAnotacao(userId, id, n.texto)).catch(() => {});
      },
    }),
  );

  const salvar = (bruto: string) => {
    void bloco.falar(bruto).catch(() => {
      naoSalvosRef.current.push(bruto);
      setErroAoSalvar(true);
    });
  };
  const salvarRef = useRef(salvar);
  salvarRef.current = salvar;

  // Assistente na aula: cada pausa longa vira um pedido. Nada dele é gravado sem clique,
  // e o que não for reconhecido vira anotação.
  const [disponivel] = useState(() => lerAceiteVoz(userId).length > 0);
  const [ligado, setLigado] = useState(false);
  const [pensando, setPensando] = useState(false);
  const [cartao, setCartao] = useState<CartaoDaAula | null>(null);
  const [recado, setRecado] = useState('');
  const ligadoRef = useRef(false);
  /** Há um pedido sendo entendido ou um cartão aberto: a fala volta a ser anotação. */
  const ocupadoRef = useRef(false);
  const pendenteRef = useRef('');
  const vivoRef = useRef(true);
  const pedidoRef = useRef(0);

  const pedirRef = useRef<(frase: string) => void>(() => {});
  pedirRef.current = (frase) => {
    if (!vivoRef.current) return salvarRef.current(frase);
    ocupadoRef.current = true;
    pendenteRef.current = frase;
    setPensando(true);
    setRecado('');
    const notaAnterior = notas[notas.length - 1]?.id ?? null;
    const contexto = montarContextoDaTela(window.location.pathname, {
      disciplina: pistas.disciplinaNome,
      topico: pistas.topicoNome,
      subtopico: pistas.subtopicoNome,
      aula: {},
    });
    void interpretarNaAula(userId, frase, contexto).then((r) => {
      // Painel fechado no meio: a frase já foi salva na saída
      if (!vivoRef.current) return;
      pendenteRef.current = '';
      setPensando(false);
      if ('pedido' in r) {
        setCartao({ n: ++pedidoRef.current, frase, pedido: r.pedido, notaAnterior });
      } else {
        ocupadoRef.current = false;
        salvarRef.current(frase);
        setRecado(r.aviso);
      }
    });
  };
  const [espera] = useState(() => criarEsperaDePausa((frase) => pedirRef.current(frase)));

  const fecharCartao = () => {
    ocupadoRef.current = false;
    setCartao(null);
  };

  const voz = useDitadoVoz({
    modo: 'continuo',
    semLimiteDeSilencio: true,
    onTexto: ({ final, parcial: provisorio }) => {
      const novo = trechoNovo(final, salvoRef.current);
      salvoRef.current = final;
      if (ligadoRef.current && !ocupadoRef.current) espera.ouvir(novo, provisorio);
      else if (novo) salvarRef.current(novo);
      bloco.atividade(provisorio);
      parcialRef.current = provisorio;
      setParcial(provisorio);
    },
    onErro: (mensagem) => {
      if (mensagem === mensagemErroDitado('not-allowed')) setBloqueado(true);
      else if (mensagem === mensagemErroDitado('network')) setSemInternet(true);
      else toast.error(mensagem);
    },
    // Parou o microfone (botão ou Espaço): envia o pedido sem esperar a pausa
    onFim: () => {
      espera.enviar();
      void bloco.fechar();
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
  useEffect(() => {
    vivoRef.current = true;
    return () => {
      vivoRef.current = false;
      for (const texto of [pendenteRef.current, espera.retirar(), parcialRef.current]) {
        if (texto.trim()) salvarRef.current(texto);
      }
      void bloco.fechar();
      pendenteRef.current = '';
      parcialRef.current = '';
    };
  }, [espera, bloco]);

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
    void bloco.fechar();
    voz.iniciar();
  };

  // Só volta a tocar se fomos nós que pausamos
  const retomarRef = useRef(false);

  const parar = () => {
    voz.parar();
    if (!retomarRef.current) return;
    retomarRef.current = false;
    void obterVideo?.()?.play()?.catch(() => {});
  };

  // Espaço: pausa a aula e liga o microfone; de novo, desliga e volta. Assim o áudio da aula não vaza.
  const espacoRef = useRef<() => void>(() => {});
  espacoRef.current = () => {
    if (voz.ouvindo) return parar();
    const video = obterVideo?.();
    if (video && !video.paused) {
      video.pause();
      retomarRef.current = true;
      // Se a aula voltar a tocar por outro caminho, o microfone desliga
      video.addEventListener(
        'play',
        () => {
          retomarRef.current = false;
          voz.parar();
        },
        { once: true },
      );
    }
    comecar();
  };

  const podeUsarEspaco = voz.suportado && !bloqueado && (voz.ouvindo || !semInternet);

  useEffect(() => {
    if (!podeUsarEspaco) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      const alvo = e.target as HTMLElement | null;
      if (alvo?.closest?.("input, textarea, select, [contenteditable='true'], [role='dialog'], [role='alertdialog']")) return;
      // Impede o player, a rolagem da página e o botão em foco de reagirem também
      e.preventDefault();
      e.stopPropagation();
      if (e.type === 'keydown' && !e.repeat) espacoRef.current();
    };
    window.addEventListener('keydown', tecla, true);
    window.addEventListener('keyup', tecla, true);
    return () => {
      window.removeEventListener('keydown', tecla, true);
      window.removeEventListener('keyup', tecla, true);
    };
  }, [podeUsarEspaco]);

  // Alt+M comanda o microfone da aula. Captura antes do atalho do assistente, para não cortar a gravação
  const podeUsarRef = useRef(podeUsarEspaco);
  podeUsarRef.current = podeUsarEspaco;
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (!ehAtalhoDoMicrofone(e)) return;
      e.preventDefault();
      e.stopPropagation();
      if (podeUsarRef.current) espacoRef.current();
    };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, []);

  const alternarAssistente = () => {
    setRecado('');
    if (ligadoRef.current) {
      ligadoRef.current = false;
      setLigado(false);
      // Frase pela metade ao desligar vira anotação
      const resto = espera.retirar();
      if (resto) salvar(resto);
      return;
    }
    ligadoRef.current = true;
    setLigado(true);
    // Pausa o vídeo e liga o microfone, para o áudio da aula não entrar no pedido
    if (!voz.ouvindo) espacoRef.current();
  };

  const situacaoDoAssistente = pensando
    ? 'Entendendo seu pedido...'
    : cartao
      ? 'Confira o cartão. Enquanto ele estiver aberto, o que você falar vira anotação.'
      : ligado
        ? recado || 'Assistente ligado: fale o pedido e faça uma pausa.'
        : recado;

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
      horizontal={horizontal}
      onFechar={onFechar}
      tituloDaAula={titulo}
      situacao={situacao}
      onComecar={comecar}
      onParar={parar}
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
      assistente={{
        disponivel,
        ligado,
        situacao: situacaoDoAssistente,
        onAlternar: alternarAssistente,
        cartao: cartao ? (
          <CartaoAssistenteAula
            key={cartao.n}
            userId={userId}
            cartao={cartao}
            onNovaNota={(texto, marcadores = []) =>
              salvarAnotacao(userId, texto, 'digitado', async (dic) => resolverContexto(pistas, dic), [marca, ...marcadores])
            }
            onSalvarFrase={() => {
              salvar(cartao.frase);
              fecharCartao();
            }}
            onFechar={fecharCartao}
          />
        ) : null,
      }}
    />
  );
}
