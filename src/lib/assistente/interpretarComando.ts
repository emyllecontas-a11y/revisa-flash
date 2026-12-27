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

export function telaPedida(frase: string) {
  const alvo = limpar(frase).match(ABRIR)?.[1];
  return alvo && Object.prototype.hasOwnProperty.call(TELAS, alvo) ? TELAS[alvo] : null;
}

export function nomeParaEstudar(frase: string): string | null {
  return limpar(frase).match(ESTUDAR)?.[1] ?? null;
}

const PADROES: [Intencao, RegExp][] = [
  ['revisar', /^(((quero )?(comecar|iniciar|fazer|ver) )?((as )?minhas |as )?revisoes|(quero )?revisar|(comecar|iniciar) (a )?revisao)$/],
  ['atrasados', /^((mostrar|mostra|mostre|ver|abrir) )?((os|as) )?((meus|minhas) )?((conteudos )?atrasados|(atividades )?atrasadas)$/],
  ['estudar', ESTUDAR],
  ['resumo', /^(bom dia|boa tarde|boa noite|(qual (e )?)?(o )?(meu )?resumo( do( meu)? dia| de hoje)?)$/],
  ['tarefas_hoje', /^((quais (sao )?)?(as )?(minhas )?tarefas (de|para) hoje|o que (eu )?tenho (para |pra )?(fazer )?hoje|o que fazer hoje)$/],
  ['ajuda', /^(ajuda|o que voce (faz|sabe fazer))$/],
  ['cancelar', /^(cancelar|cancela|fechar|sair)$/],
];

export function interpretarComando(frase: string): Intencao {
  const limpa = limpar(frase);
  return PADROES.find(([, padrao]) => padrao.test(limpa))?.[0] ?? (telaPedida(frase) ? 'abrir_tela' : 'desconhecida');
}
