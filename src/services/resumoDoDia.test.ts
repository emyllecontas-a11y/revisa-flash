import { describe, expect, it } from 'vitest';
import { montarResumoDoDia, type DadosResumo } from './resumoDoDiaService';
import { interpretarComando } from '@/lib/assistente/interpretarComando';
import { fraseDoResumo } from '@/lib/assistente/frasesDoResumo';

const agora = new Date(2026, 11, 28, 0, 1);
const em = (dia: number, hora = 12) => new Date(2026, 11, dia, hora).toISOString();
const base = (extra: Partial<DadosResumo> = {}): DadosResumo => ({
  revisoes: [],
  revisoesSub: [],
  plano: { blocks: [], extras: [], timelines: [], tasks: [], occurrences: [], pauses: [], lessons: [], topics: new Map() },
  limite: 5,
  concluidasHoje: 0,
  ...extra,
});

describe('montarResumoDoDia', () => {
  it('vazio', () => {
    const r = montarResumoDoDia(base(), agora);
    expect(fraseDoResumo(r, agora)).toBe('Nada pendente para hoje.');
  });
  it('D1/D2 do mesmo item, subtópico e virada do dia', () => {
    const r = montarResumoDoDia(
      base({
        revisoes: [
          { id: 'a', topico_id: 't', review_level: 1, nextReviewDate: em(27, 23) },
          { id: 'b', topico_id: 't', review_level: 2, nextReviewDate: em(27) },
        ],
        revisoesSub: [{ id: 'c', subtopico_id: 's', review_level: 1, nextReviewDate: em(28, 0) }],
      }),
      agora,
    );
    expect([r.revisoesAtrasadas, r.revisoesHoje]).toEqual([1, 1]);
    expect(fraseDoResumo(r, agora)).toBe('Bom dia! Você tem 1 revisão para hoje e 1 revisão atrasada.');
  });
  it('cota', () => {
    const revisoes = [1, 2, 3].map((n) => ({ id: `${n}`, topico_id: `${n}`, review_level: 1, nextReviewDate: em(20) }));
    const r = montarResumoDoDia(base({ revisoes, limite: 2 }), agora);
    expect(r.cota).toBe(2);
    expect(fraseDoResumo(r, agora)).toContain('3 revisões atrasadas. Pelo seu limite diário, 2 atrasadas cabem hoje.');
  });
});

describe('interpretarComando', () => {
  it.each([
    ['Bom dia!', 'resumo'],
    ['Resumo do dia', 'resumo'],
    ['por favor, quais são minhas tarefas de hoje?', 'tarefas_hoje'],
    ['o que você faz', 'ajuda'],
    ['cancelar', 'cancelar'],
    ['abrir meu calendário', 'abrir_tela'],
    ['qual é a capital da França', 'desconhecida'],
  ])('%s', (frase, esperado) => expect(interpretarComando(frase)).toBe(esperado));
});

describe('tarefas das anotações no resumo', () => {
  it('conta só as abertas sem prazo ou até hoje', () => {
    const t = (id: string, extra: object) =>
      ({ id, dia: '2026-01-01', texto: 'x', marcadores: ['tarefa'], is_deleted: false, tarefa_prazo: null, tarefa_feita_em: null, ...extra }) as any;
    const r = montarResumoDoDia(base({ notas: [t('a', {}), t('b', { tarefa_prazo: '2999-01-01' }), t('c', { tarefa_feita_em: 'a' })] }), agora);
    expect(r.tarefas).toBe(1);
  });
});
