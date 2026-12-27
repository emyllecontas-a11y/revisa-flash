import { describe, expect, it } from 'vitest';
import type { Assunto } from '@/lib/notas/reconhecerAssuntos';
import { apelidoRepetido, chavesDoAssunto, diasDeEstudo, notaDoAssunto, separarPorAba } from './historicoDoAssunto';

const d: Assunto = { tipo: 'disciplina', id: 'd', nome: 'Português', disciplinaId: 'd', apelidos: [] };
const t: Assunto = { tipo: 'topico', id: 't', nome: 'Verbos', disciplinaId: 'd', apelidos: [] };
const s: Assunto = { tipo: 'subtopico', id: 's', nome: 'Ligação', disciplinaId: 'd', topicoId: 't', apelidos: [] };
const dic = [d, t, s];
const nota = (extra: object = {}): any => ({ dia: '2026-12-20', marcadores: [], vinculos: [], duvida_resolvida_em: null, ...extra });
const vinculo = (tipo: string, alvo_id: string, sugestao = false) => ({ tipo, alvo_id, origem: 'texto', sugestao });

describe('página do assunto', () => {
  it('disciplina reúne tópicos; tópico não reúne subtópicos; sugestão não conta', () => {
    const n = nota({ vinculos: [vinculo('subtopico', 's')] });
    expect(notaDoAssunto(n, chavesDoAssunto(d, dic))).toBe(true);
    expect(notaDoAssunto(n, chavesDoAssunto(t, dic))).toBe(false);
    expect(notaDoAssunto(nota({ vinculos: [vinculo('topico', 't', true)] }), chavesDoAssunto(t, dic))).toBe(false);
  });
  it('separa por aba e tira dúvida resolvida', () => {
    const abas = separarPorAba([
      nota({ marcadores: ['duvida', 'errei'] }),
      nota({ marcadores: ['duvida'], duvida_resolvida_em: '2026-12-21T10:00:00Z' }),
    ]);
    expect([abas.duvidas.length, abas.erros.length, abas.todas.length]).toEqual([1, 1, 2]);
  });
  it('junta estudo, revisão e anotação sem repetir datas', () => {
    const dias = diasDeEstudo(
      t,
      dic,
      [
        { date: '2026-12-20', discipline: 'portugues', topic: 'Verbos › Ligação' },
        { date: '2026-12-20', discipline: 'Português', topic: 'Verbos' },
        { date: '2026-12-19', discipline: 'Outra', topic: 'Verbos' },
      ],
      [
        { topico_id: 't', completedAt: '2026-12-22T15:00:00Z' },
        { topico_id: 't', completedAt: null },
        { subtopico_id: 's', completedAt: '2026-12-23T15:00:00Z' },
      ],
      [nota()],
    );
    expect(dias).toEqual([
      { dia: '2026-12-22', atividades: ['revisao'] },
      { dia: '2026-12-20', atividades: ['estudo', 'anotacao'] },
    ]);
  });
  it('subtópico só conta o registro dele', () => {
    const r = [{ date: '2026-12-01', discipline: 'Português', topic: 'Verbos' }];
    expect(diasDeEstudo(s, dic, r, [], [])).toEqual([]);
  });
  it('apelido repetido ignora acento e maiúscula', () => {
    expect(apelidoRepetido('ligacao', ['Ligação'])).toBe(true);
  });
});
