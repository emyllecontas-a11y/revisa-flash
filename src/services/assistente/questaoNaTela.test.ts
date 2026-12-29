import { describe, expect, it } from 'vitest';
import { dadosDaQuestao, questaoNaTela, registrarQuestao, textoDoErro } from './questaoNaTela';

const q = dadosDaQuestao(
  { id: 'q1', enunciado: '<p>Qual bloqueia o AT1?</p>', area: 'Farmacologia',
    alternativas: [{ letra: 'A', texto: 'Captopril', correta: false }, { letra: 'B', texto: 'Losartana', correta: true }] },
  'A',
);

describe('questão na tela', () => {
  it('monta o texto do erro com assunto e respostas', () => {
    expect(textoDoErro('Errei porque confundi', q)).toBe(
      'Errei porque confundi\nAssunto: Farmacologia\nQuestão: Qual bloqueia o AT1?\nMarquei: A) Captopril\nResposta certa: B) Losartana',
    );
  });

  it('esquece a questão quando ela sai da tela', () => {
    const sair = registrarQuestao(q);
    expect(questaoNaTela()?.id).toBe('q1');
    sair();
    expect(questaoNaTela()).toBeUndefined();
  });
});
