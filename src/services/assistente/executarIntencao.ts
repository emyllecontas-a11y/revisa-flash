// Lista fechada de ações do assistente. Nenhuma delas grava dados.
import { interpretarComando, nomeParaEstudar, normalizarFrase, pedidoDeReorganizacao, telaPedida } from '@/lib/assistente/interpretarComando';
import { fraseDoResumo, nadaPendente } from '@/lib/assistente/frasesDoResumo';
import type { Opcao } from '@/lib/assistente/tipos';
import { entenderComIA, type Entendimento } from '@/services/assistente/entenderComIA';
import { carregarResumoDoDia, type ResumoDoDia } from '@/services/resumoDoDiaService';

export interface Resposta {
  estado: 'respondendo' | 'nada-pendente' | 'nao-entendido';
  /** O que é mostrado e falado. */
  texto: string;
  navegarPara?: string;
  opcoes?: Opcao[];
  proximas?: ResumoDoDia['proximas'];
  fechar?: boolean;
  reorganizar?: { disciplina?: string; desde?: string; desfazer?: boolean };
}

export interface Assuntos {
  disciplinas: { id: string; name: string }[];
  topicos: { id: string; name: string; discipline_id: string }[];
}

export async function carregarAssuntos(userId: string): Promise<Assuntos> {
  const { getDb } = await import('@/lib/db');
  const db: any = await getDb();
  const ler = async (colecao: string) =>
    (await db[colecao].find({ selector: { user_id: userId, isDeleted: { $ne: true } } }).exec()).map((d: any) => d.toJSON());
  const [disciplinas, topicos] = await Promise.all([ler('disciplines'), ler('topics')]);
  return { disciplinas, topicos };
}

/** Só nomes inteiros: nunca aproxima com "contém". */
export function procurarAssunto(nome: string, { disciplinas, topicos }: Assuntos): Opcao[] {
  const achar = (alvo: string): Opcao[] => [
    ...disciplinas
      .filter((d) => normalizarFrase(d.name) === alvo)
      .map((d) => ({ id: `d:${d.id}`, rotulo: `${d.name} (disciplina)`, caminho: `/conteudo?disciplina_id=${encodeURIComponent(d.id)}` })),
    ...topicos.flatMap((t) => {
      const disciplina = disciplinas.find((d) => d.id === t.discipline_id);
      return disciplina && normalizarFrase(t.name) === alvo
        ? [{ id: `t:${t.id}`, rotulo: `${t.name} (${disciplina.name})`, caminho: `/conteudo?topic_id=${encodeURIComponent(t.id)}` }]
        : [];
    }),
  ];
  const exatos = achar(nome);
  return exatos.length ? exatos : achar(nome.replace(/^(o|a|os|as) /, ''));
}

const responder = (texto: string, extra: Partial<Resposta> = {}): Resposta => ({ estado: 'respondendo', texto, ...extra });

export async function executarIntencao(
  frase: string,
  userId: string,
  fontes: {
    resumo: typeof carregarResumoDoDia;
    assuntos: typeof carregarAssuntos;
    entender?: (frase: string) => Promise<Entendimento>;
  } = { resumo: carregarResumoDoDia, assuntos: carregarAssuntos, entender: entenderComIA },
): Promise<Resposta> {
  const naoEntendi: Resposta = { estado: 'nao-entendido', texto: 'Não entendi essa frase.' };
  switch (interpretarComando(frase)) {
    case 'cancelar':
      return responder('', { fechar: true });
    case 'ajuda':
      return responder('Posso dizer o resumo do dia, abrir telas, começar as revisões, mostrar os atrasados, empurrar uma disciplina atrasada (diga "estou atrasada em" e o nome) e abrir uma disciplina ou um tópico para estudar e anotar o que você disser depois de "anotar que". Comece com "dúvida", "importante", "errei" ou "tarefa" para já marcar a anotação.');
    case 'revisar':
      return responder('Abrindo suas revisões.', { navegarPara: '/revisar' });
    case 'atrasados':
      return responder('Abrindo os atrasados no Calendário.', { navegarPara: '/calendario?foco=atrasados' });
    case 'reorganizar':
      return responder('Vamos reorganizar. Nada muda antes de você confirmar.', { reorganizar: pedidoDeReorganizacao(frase) });
    case 'desfazer_reorganizacao':
      return responder('Aqui está a última reorganização.', { reorganizar: { desfazer: true } });
    case 'abrir_tela': {
      const tela = telaPedida(frase);
      return tela ? responder(`Abrindo ${tela.nome}.`, { navegarPara: tela.caminho }) : naoEntendi;
    }
    case 'estudar': {
      const nome = nomeParaEstudar(frase)!;
      const achados = procurarAssunto(nome, await fontes.assuntos(userId));
      if (!achados.length) return responder(`Não encontrei "${nome}". Diga o nome completo da disciplina ou do tópico.`);
      if (achados.length > 1) return responder('Encontrei mais de um. Qual deles?', { opcoes: achados });
      return responder(`Abrindo ${achados[0].rotulo}.`, { navegarPara: achados[0].caminho });
    }
    case 'resumo':
    case 'tarefas_hoje': {
      const agora = new Date();
      const resumo = await fontes.resumo(userId, agora);
      const navegarPara = interpretarComando(frase) === 'tarefas_hoje' ? '/calendario' : undefined;
      if (nadaPendente(resumo)) return { estado: 'nada-pendente', texto: 'Nada pendente para hoje.', navegarPara };
      return responder(fraseDoResumo(resumo, agora), { proximas: resumo.proximas, navegarPara });
    }
    default: {
      const entendido = await fontes.entender?.(frase);
      if (!entendido) return naoEntendi;
      if ('aviso' in entendido) return responder(entendido.aviso);
      // Uma vez só: o comando volta pelos padrões fixos, sem chamar a IA de novo
      return executarIntencao(entendido.comando, userId, { ...fontes, entender: undefined });
    }
  }
}
