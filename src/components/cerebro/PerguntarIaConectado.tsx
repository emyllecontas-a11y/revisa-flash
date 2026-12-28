// Liga o botão e o painel (visual do Lovable) às anotações do assunto e à IA.
import { useEffect, useRef, useState } from 'react';
import { BotaoDitado } from '@/components/flashcards/BotaoDitado';
import { MAXIMO_DA_PERGUNTA, selecionarAnotacoes, separarResposta } from '@/lib/perguntar/contextoDaPergunta';
import type { StudyNote } from '@/services/notas/tipos';
import { perguntarIa } from '@/services/perguntarIa';
import { parseLocalDate } from '@/utils/date';
import { BotaoPerguntarIa } from './BotaoPerguntarIa';
import { PainelPerguntarIa, type EstadoPerguntarIa, type RespostaDaIa } from './PainelPerguntarIa';

const dataCurta = (dia: string) => parseLocalDate(dia).toLocaleDateString('pt-BR');

type Selecao = ReturnType<typeof selecionarAnotacoes>;

export function PerguntarIaConectado({ nomeDoAssunto, notas, carregando }: {
  nomeDoAssunto: string;
  notas: StudyNote[];
  carregando: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [estado, setEstado] = useState<EstadoPerguntarIa>('inicio');
  const [pergunta, setPergunta] = useState('');
  // Fica parado entre a conferência e o envio: vai exatamente o que foi mostrado
  const [selecao, setSelecao] = useState<Selecao>({ escolhidas: [], foraDoLimite: 0 });
  const [resposta, setResposta] = useState<RespostaDaIa>();
  const [mensagem, setMensagem] = useState<string>();
  const campo = useRef<HTMLTextAreaElement>(null);
  const pedido = useRef<AbortController | null>(null);
  const dias = useRef(new Map<string, string>());

  useEffect(() => () => pedido.current?.abort(), []);

  const temAnotacao = () => selecionarAnotacoes(notas).escolhidas.length > 0;

  const abrir = () => {
    // Uma resposta já recebida continua lá ao reabrir
    if (estado !== 'carregando' && estado !== 'resposta') {
      setEstado(!temAnotacao() ? 'sem_anotacoes' : !navigator.onLine ? 'sem_internet' : 'inicio');
    }
    setAberto(true);
  };

  const conferir = () => {
    const nova = selecionarAnotacoes(notas);
    setSelecao(nova);
    setEstado(nova.escolhidas.length ? 'conferencia' : 'sem_anotacoes');
  };

  const enviar = async () => {
    if (!navigator.onLine) return setEstado('sem_internet');
    pedido.current?.abort();
    const controle = new AbortController();
    pedido.current = controle;
    const enviadas = selecao.escolhidas;
    setEstado('carregando');
    const r = await perguntarIa(
      {
        assunto: nomeDoAssunto,
        pergunta: pergunta.trim().slice(0, MAXIMO_DA_PERGUNTA),
        anotacoes: enviadas.map(({ numero, dia, texto }) => ({ numero, dia, texto })),
      },
      controle.signal,
    );
    if (controle.signal.aborted) return;
    if (r.tipo === 'erro') {
      setMensagem(r.mensagem);
      setEstado(r.codigo);
      return;
    }
    const { texto, conhecimentoGeral, citados } = separarResposta(r.texto, enviadas.length);
    dias.current = new Map(enviadas.map((a) => [a.id, a.dia]));
    setResposta({
      texto: texto || 'Suas anotações não trazem essa resposta.',
      conhecimentoGeral,
      fontes: enviadas
        .filter((a) => citados.includes(a.numero))
        .map((a) => ({ id: a.id, numero: a.numero, data: dataCurta(a.dia) })),
    });
    setEstado('resposta');
  };

  return (
    <>
      <BotaoPerguntarIa onClick={abrir} aberto={aberto} disabled={carregando} />
      <PainelPerguntarIa
        aberto={aberto}
        onFechar={() => setAberto(false)}
        nomeDoAssunto={nomeDoAssunto}
        estado={estado}
        pergunta={pergunta}
        onMudarPergunta={setPergunta}
        campoRef={campo}
        acaoDoCampo={<BotaoDitado variante="pilula" textareaRef={campo} valor={pergunta} onChange={setPergunta} />}
        onEscolherAtalho={(atalho) => {
          if (atalho === 'tirar_duvida') {
            if (!pergunta.trim()) setPergunta('Tenho uma dúvida: ');
            campo.current?.focus();
            return;
          }
          setPergunta(
            atalho === 'explicar'
              ? 'Explique este assunto com base nas minhas anotações.'
              : 'Resuma as minhas anotações deste assunto.',
          );
          conferir();
        }}
        onContinuar={conferir}
        anotacoes={selecao.escolhidas.map((a) => ({ id: a.id, numero: a.numero, data: dataCurta(a.dia), trecho: a.texto }))}
        foraDoLimite={selecao.foraDoLimite}
        onEnviar={() => void enviar()}
        onVoltar={() => setEstado('inicio')}
        onCancelar={() => {
          pedido.current?.abort();
          setEstado('conferencia');
        }}
        resposta={resposta}
        // Abre o dia da anotação em outra aba, para a resposta não se perder
        onAbrirAnotacao={(id) => {
          const dia = dias.current.get(id);
          if (dia) window.open(`/cerebro?dia=${dia}`, '_blank', 'noopener');
        }}
        onNovaPergunta={() => {
          setPergunta('');
          setEstado('inicio');
        }}
        mensagemErro={mensagem}
        onTentarNovamente={() => void enviar()}
      />
    </>
  );
}
