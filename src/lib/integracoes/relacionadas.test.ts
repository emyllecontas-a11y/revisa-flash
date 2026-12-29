import { describe, expect, it } from 'vitest';
import type { Assunto } from '@/lib/notas/reconhecerAssuntos';
import type { StudyNote } from '@/services/notas/tipos';
import { notasRelacionadas } from './relacionadas';

const dicionario: Assunto[] = [
  { tipo: 'disciplina', id: 'd', nome: 'Cardiologia', disciplinaId: 'd', apelidos: [] },
  { tipo: 'topico', id: 't', nome: 'Hipertensão', disciplinaId: 'd', apelidos: [] },
  { tipo: 'subtopico', id: 's', nome: 'Diuréticos', disciplinaId: 'd', topicoId: 't', apelidos: [] },
];

const nota = (id: string, alvo: 'd' | 't' | 's', extra: Partial<StudyNote> = {}, origem = 'manual') =>
  ({
    id,
    user_id: 'u1',
    texto: `nota ${id}`,
    updated_at: '2026-01-01',
    is_deleted: false,
    conflito_de: null,
    erro_id: null,
    vinculos: [{ tipo: alvo === 'd' ? 'disciplina' : alvo === 't' ? 'topico' : 'subtopico', alvo_id: alvo, origem, sugestao: false }],
    ...extra,
  }) as unknown as StudyNote;

const tela = { disciplinaNome: 'Cardiologia', topicoNome: 'Hipertensão' };
const ids = (lista: StudyNote[]) => lista.map((n) => n.id);

describe('notas relacionadas', () => {
  it('citação vem antes de subtópico, que vem antes de tópico', () => {
    const notas = [nota('topico', 't'), nota('sub', 's'), nota('cita', 't', {}, 'texto')];
    expect(ids(notasRelacionadas('u1', tela, notas, dicionario))).toEqual(['cita', 'sub', 'topico']);
  });

  it('só a disciplina em comum não liga', () => {
    expect(notasRelacionadas('u1', tela, [nota('a', 'd')], dicionario)).toEqual([]);
    expect(notasRelacionadas('u1', { disciplinaNome: 'Cardiologia' }, [nota('a', 't')], dicionario)).toEqual([]);
  });

  it('ignora outra conta, excluída e cópia de conflito', () => {
    const notas = [
      nota('outra', 't', { user_id: 'u2' }),
      nota('excluida', 't', { is_deleted: true }),
      nota('copia', 't', { conflito_de: 'x' }),
    ];
    expect(notasRelacionadas('u1', tela, notas, dicionario)).toEqual([]);
  });

  it('acha o assunto citado no texto da questão', () => {
    const r = notasRelacionadas('u1', { texto: 'Paciente com hipertensão arterial.' }, [nota('a', 't')], dicionario);
    expect(ids(r)).toEqual(['a']);
  });

  it('a nota do próprio erro vem primeiro', () => {
    const notas = [nota('cita', 't', {}, 'texto'), nota('do-erro', 'd', { erro_id: 'e1' })];
    expect(ids(notasRelacionadas('u1', { ...tela, erroId: 'e1' }, notas, dicionario))).toEqual(['do-erro', 'cita']);
  });

  it('não altera as notas', () => {
    const notas = [nota('a', 't'), nota('b', 's')];
    const antes = structuredClone(notas);
    notasRelacionadas('u1', tela, notas, dicionario);
    expect(notas).toEqual(antes);
  });
});
