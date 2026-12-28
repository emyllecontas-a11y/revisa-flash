import { describe, expect, it } from 'vitest';
import { LIMITE_TOTAL, montarContextoDaTela } from './contextoDaTela';

const longo = 'palavra '.repeat(200);

describe('contexto da tela', () => {
  it('monta a aula com os dados dela', () => {
    const c = montarContextoDaTela('/aulas/d1/a1', { disciplina: 'Farmaco', aula: { titulo: 'Aula 1', trecho: longo } });
    expect(c).toMatchObject({ tipo: 'aula', disciplina: 'Farmaco', titulo_aula: 'Aula 1' });
    if (c.tipo === 'aula') expect(c.trecho_atual.length).toBeLessThanOrEqual(400);
  });

  it('resume a questão do simulado e da lista', () => {
    for (const rota of ['/simulados/s1', '/listas/l1']) {
      const c = montarContextoDaTela(rota, { questao: { texto: longo, alternativaEscolhida: 'B' } });
      expect(c).toMatchObject({ tipo: 'questao', alternativa_escolhida: 'B' });
      if (c.tipo === 'questao') expect(c.texto_questao_resumido.length).toBe(300);
    }
  });

  it('reconhece revisão, nota e erro', () => {
    expect(montarContextoDaTela('/flashcards', { card: { deck: 'D', frente: 'F' } }).tipo).toBe('revisao');
    expect(montarContextoDaTela('/cerebro/nota/n1')).toMatchObject({ tipo: 'nota', nota_id: 'n1' });
    expect(montarContextoDaTela('/cerebro', { nota: { id: 'n2' } })).toMatchObject({ tipo: 'nota', nota_id: 'n2' });
    expect(montarContextoDaTela('/erros', { erro: { id: 'e1' } }).tipo).toBe('erro');
  });

  it('fica geral e vazio sem contexto', () => {
    const vazio = { tipo: 'geral', ultima_disciplina: '', ultimo_topico: '' };
    for (const rota of ['/', '/flashcards', '/erros', '/cerebro/mapa', '/aulas/d1/topico/x']) {
      expect(montarContextoDaTela(rota)).toEqual(vazio);
    }
  });

  it('não mistura dados de outra ficha', () => {
    const c = montarContextoDaTela('/cerebro/nota/n1', { nota: { id: 'outra', hashTexto: 'h', conceitos: ['x'] } });
    expect(c).toMatchObject({ hash_texto: '', conceitos_ja_identificados: [] });
  });

  it('respeita o limite total', () => {
    const c = montarContextoDaTela('/aulas/d1/a1', {
      disciplina: longo, topico: longo, subtopico: longo, aula: { titulo: longo, trecho: longo },
    });
    expect(JSON.stringify(c).length).toBeLessThanOrEqual(LIMITE_TOTAL);
  });

  it('não leva campos que não foram pedidos', () => {
    const estado = { card: { deck: 'D', frente: 'F', verso: 'segredo' } };
    expect(JSON.stringify(montarContextoDaTela('/flashcards', estado))).not.toContain('segredo');
  });
});
