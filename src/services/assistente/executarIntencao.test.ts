import { describe, expect, it } from 'vitest';
import { executarIntencao } from './executarIntencao';

const assuntos = {
  disciplinas: [{ id: 'p', name: 'Português' }, { id: 'o', name: 'Odontologia' }],
  topicos: [
    { id: '1', name: 'Verbos', discipline_id: 'p' },
    { id: '2', name: 'Introdução', discipline_id: 'p' },
    { id: '3', name: 'Introdução', discipline_id: 'o' },
  ],
};
const fontes = {
  assuntos: async () => assuntos,
  resumo: async () => ({ revisoesAtrasadas: 0, revisoesHoje: 1, cota: 0, aulasHoje: 0, conteudosAtrasados: 0, tarefas: 0, proximas: [] }),
};
const rodar = (frase: string) => executarIntencao(frase, 'u', fontes);

describe('executarIntencao', () => {
  it.each([
    ['começar minhas revisões', '/calendario'],
    ['abrir meu calendário', '/calendario'],
    ['abrir o caderno de erros', '/erros'],
    ['mostrar os conteúdos atrasados', '/calendario?foco=atrasados'],
    ['quero estudar português', '/conteudo?disciplina_id=p'],
    ['estudar verbos', '/conteudo?topic_id=1'],
    ['quais são minhas tarefas de hoje', '/calendario'],
  ])('%s', async (frase, caminho) => expect((await rodar(frase)).navegarPara).toBe(caminho));

  it('nome repetido vira opções, sem navegar', async () => {
    const r = await rodar('estudar introdução');
    expect(r.opcoes).toHaveLength(2);
    expect(r.navegarPara).toBeUndefined();
  });
  it.each(['estudar verbo', 'estudar química', 'abrir a geladeira', 'abrir constructor'])(
    'não aproxima nem inventa: %s',
    async (frase) => expect((await rodar(frase)).navegarPara).toBeUndefined(),
  );
});
