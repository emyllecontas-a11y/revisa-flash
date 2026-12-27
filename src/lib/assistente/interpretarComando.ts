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

const PADROES: [Intencao, RegExp][] = [
  ['resumo', /^(bom dia|boa tarde|boa noite|(qual (e )?)?(o )?(meu )?resumo( do( meu)? dia| de hoje)?)$/],
  ['tarefas_hoje', /^((quais (sao )?)?(as )?(minhas )?tarefas (de|para) hoje|o que (eu )?tenho (para |pra )?(fazer )?hoje|o que fazer hoje)$/],
  ['ajuda', /^(ajuda|o que voce (faz|sabe fazer))$/],
  ['cancelar', /^(cancelar|cancela|fechar|sair)$/],
];

export function interpretarComando(frase: string): Intencao {
  const limpa = normalizarFrase(frase)
    .replace(/^((ei|oi|ola|por favor) )+/, '')
    .replace(/( por favor)+$/, '');
  return PADROES.find(([, padrao]) => padrao.test(limpa))?.[0] ?? 'desconhecida';
}
