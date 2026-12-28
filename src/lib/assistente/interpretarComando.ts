import { marcadorFalado } from '@/lib/notas/marcadores';
import type { Intencao } from './tipos';

export function normalizarFrase(frase: string): string {
  return frase
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const TELAS: Record<string, { caminho: string; nome: string }> = {
  inicio: { caminho: '/', nome: 'o Início' },
  conteudo: { caminho: '/conteudo', nome: 'os Conteúdos' },
  conteudos: { caminho: '/conteudo', nome: 'os Conteúdos' },
  calendario: { caminho: '/calendario', nome: 'o Calendário' },
  sessoes: { caminho: '/sessoes', nome: 'as Sessões' },
  aulas: { caminho: '/aulas', nome: 'as Aulas' },
  erros: { caminho: '/erros', nome: 'o Caderno de Erros' },
  'caderno de erros': { caminho: '/erros', nome: 'o Caderno de Erros' },
  flashcards: { caminho: '/flashcards', nome: 'os Flashcards' },
  'flash cards': { caminho: '/flashcards', nome: 'os Flashcards' },
  simulados: { caminho: '/simulados', nome: 'os Simulados' },
  configuracoes: { caminho: '/configuracoes', nome: 'as Configurações' },
  comunidade: { caminho: '/comunidade', nome: 'a Comunidade' },
};

const ABRIR = /^(?:abrir|abre|abra|ir para|vai para) (?:(?:o|a|os|as) )?(?:(?:meu|minha|meus|minhas) )?(.+)$/;
const ESTUDAR = /^(?:(?:eu )?(?:quero|vou) )?estudar (.+)$/;

function limpar(frase: string): string {
  return normalizarFrase(frase)
    .replace(/^((ei|oi|ola|por favor|pode) )+/, '')
    .replace(/( por favor)+$/, '');
}

const ANOTAR = /^\s*(?:(?:ei|oi|olá|ola|por favor|pode)(?![\p{L}])[\s,]*)*(?:anotar|anota|anote)(?![\p{L}])(?:[\s,]+que(?![\p{L}]))?[\s,.:;–-]*([\s\S]*)$/iu;

/** "Dúvida ..." sem "anotar" na frente também é anotação, se vier algo depois da palavra. */
function anotacaoComMarcador(frase: string): string | null {
  const limpa = normalizarFrase(frase);
  if (!marcadorFalado(frase) || !limpa.includes(' ') || /^tarefa (de|para) hoje$/.test(limpa)) return null;
  return frase.trim();
}

/** O que vem depois de "anotar (que)". null: não é pedido de anotação; '': falta dizer o quê. */
export function conteudoDaAnotacao(frase: string): string | null {
  const achado = frase.match(ANOTAR);
  if (!achado) return anotacaoComMarcador(frase);
  const resto = achado[1].trim();
  return /^(por favor)?[\s.!?]*$/i.test(resto) ? '' : resto;
}

export function telaPedida(frase: string) {
  const alvo = limpar(frase).match(ABRIR)?.[1];
  return alvo && Object.prototype.hasOwnProperty.call(TELAS, alvo) ? TELAS[alvo] : null;
}

export function nomeParaEstudar(frase: string): string | null {
  return limpar(frase).match(ESTUDAR)?.[1] ?? null;
}

const REORGANIZAR =
  /^(?:(?:eu )?(?:estou|to|tou) (?:muito )?atrasad[ao] (?:em|no|na|nos|nas) (?:(?:conteudos?|materias?) (?:de|da|do) )?|(?:reorganizar|reorganiza|empurrar|empurra) (?:(?:o|a) )?(?:(?:cronograma|disciplina|materia) (?:(?:de|da|do) )?)?)(.+?)(?: desde (?:(?:o|a) )?(.+))?$/;

export function pedidoDeReorganizacao(frase: string): { disciplina?: string; desde?: string } {
  const achado = limpar(frase).match(REORGANIZAR);
  return { disciplina: achado?.[1], desde: achado?.[2] };
}

const PADROES: [Intencao, RegExp][] = [
  ['desfazer_reorganizacao', /^desfazer (a )?reorganizacao$/],
  ['reorganizar', REORGANIZAR],
  ['reorganizar', /^(quero )?(reorganizar|reorganiza)( (o )?(meu )?cronograma)?$/],
  ['revisar', /^(((quero )?(comecar|iniciar|fazer|ver) )?((as )?minhas |as )?revisoes|(quero )?revisar|(comecar|iniciar) (a )?revisao)$/],
  ['atrasados', /^((mostrar|mostra|mostre|ver|abrir) )?((os|as) )?((meus|minhas) )?((conteudos )?atrasados|(atividades )?atrasadas)$/],
  ['estudar', ESTUDAR],
  ['resumo', /^(bom dia|boa tarde|boa noite|(qual (e )?)?(o )?(meu )?resumo( do( meu)? dia| de hoje)?)$/],
  ['tarefas_hoje', /^((quais (sao )?)?(as )?(minhas )?tarefas (de|para) hoje|o que (eu )?tenho (para |pra )?(fazer )?hoje|o que fazer hoje)$/],
  ['ajuda', /^(ajuda|o que voce (faz|sabe fazer))$/],
  ['cancelar', /^(cancelar|cancela|fechar|sair)$/],
];

export function interpretarComando(frase: string): Intencao {
  // Vem antes de tudo: depois do prefixo, "abrir" ou "revisar" são só conteúdo
  if (conteudoDaAnotacao(frase) !== null) return 'anotar';
  const limpa = limpar(frase);
  return PADROES.find(([, padrao]) => padrao.test(limpa))?.[0] ?? (telaPedida(frase) ? 'abrir_tela' : 'desconhecida');
}
