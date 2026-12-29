import { describe, expect, it } from 'vitest';
import type { Assunto } from '@/lib/notas/reconhecerAssuntos';
import type { StudyNote } from '@/services/notas/tipos';
import {
  cardsRelacionados, errosRelacionados, escopoDaNota, escopoDoAssunto, escopoDoConceito,
  idDaDisciplina, rascunhoDoCard, subBaralhoDaNota, type CardLido, type ErroLido,
} from './cardsRelacionados';
import type { RefSalva } from './tipos';

const dicionario: Assunto[] = [
  { tipo: 'disciplina', id: 'd', nome: 'Cardiologia', disciplinaId: 'd', apelidos: ['Cardio'] },
  { tipo: 'topico', id: 't', nome: 'Hipertensão', disciplinaId: 'd', apelidos: ['HAS'] },
  { tipo: 'subtopico', id: 's', nome: 'Diuréticos', disciplinaId: 'd', topicoId: 't', apelidos: [] },
  { tipo: 'subtopico', id: 's2', nome: 'Betabloqueadores', disciplinaId: 'd', topicoId: 't', apelidos: [] },
  { tipo: 'disciplina', id: 'd2', nome: 'Nefrologia', disciplinaId: 'd2', apelidos: [] },
];

/** Congela tudo: qualquer tentativa de alterar nota, card ou erro faz o teste falhar. */
function congelar<T>(valor: T): T {
  if (valor && typeof valor === 'object') Object.values(valor).forEach(congelar);
  return Object.freeze(valor);
}

const nota = (extra: Partial<StudyNote> = {}) =>
  congelar({
    id: 'n1', user_id: 'u1', texto: 'Tiazídicos\nReduzem a pressão.', is_deleted: false,
    conflito_de: null, erro_id: null,
    vinculos: [{ tipo: 'subtopico', alvo_id: 's', origem: 'manual', sugestao: false }],
    ...extra,
  }) as unknown as StudyNote;

const card = (id: string, extra: Partial<CardLido> = {}) =>
  congelar<CardLido>({ id, user_id: 'u1', deck_id: 'b1', front: 'f', back: 'v', topico: 'Diuréticos', ...extra });

const erro = (id: string, extra: Partial<ErroLido> = {}) =>
  congelar<ErroLido>({ id, user_id: 'u1', question: 'q', correctAnswer: 'A', topic: 'Hipertensão', discipline_id: 'd', ...extra });

const ref = (refId: string, extra: Partial<RefSalva> = {}) =>
  congelar({
    id: `r-${refId}`, user_id: 'u1', nota_id: 'n1', ref_tipo: 'card', ref_id: refId,
    registro: 'decisao', estado: 'aceita', is_deleted: false, ...extra,
  }) as unknown as RefSalva;

const base = { userId: 'u1', notas: [] as StudyNote[], refs: [] as RefSalva[] };
const semDisciplina = () => null;
const ids = (lista: { id: string }[]) => lista.map((x) => x.id);

describe('cards deste assunto', () => {
  const cards = [
    card('sub'),
    card('topico', { topico: 'hipertensao' }),
    card('apelido', { topico: 'HAS' }),
    card('outro', { topico: 'Asma' }),
    card('sem', { topico: '' }),
  ];
  const doAssunto = (tipo: Assunto['tipo'], id: string) =>
    ids(cardsRelacionados({ ...base, escopo: escopoDoAssunto(dicionario, tipo, id), cards, disciplinaDoBaralho: semDisciplina }));

  it('tópico inclui subtópicos e apelidos; subtópico só ele', () => {
    expect(doAssunto('topico', 't').sort()).toEqual(['apelido', 'sub', 'topico']);
    expect(doAssunto('subtopico', 's')).toEqual(['sub']);
  });

  it('não mostra card de outra conta nem excluído, mesmo ligado', () => {
    const outros = [card('alheio', { user_id: 'u2' }), card('apagado', { isDeleted: true })];
    const achados = cardsRelacionados({
      ...base, notas: [nota()], refs: [ref('alheio'), ref('apagado')],
      escopo: escopoDoAssunto(dicionario, 'topico', 't'), cards: outros, disciplinaDoBaralho: semDisciplina,
    });
    expect(achados).toEqual([]);
  });

  it('baralho de outra disciplina com o mesmo sub-baralho fica fora', () => {
    const achados = cardsRelacionados({
      ...base, escopo: escopoDoAssunto(dicionario, 'topico', 't'), cards: [card('c')],
      disciplinaDoBaralho: () => idDaDisciplina('Nefrologia', dicionario),
    });
    expect(achados).toEqual([]);
  });

  it('página da disciplina inclui o baralho dela', () => {
    const achados = cardsRelacionados({
      ...base, escopo: escopoDoAssunto(dicionario, 'disciplina', 'd'), disciplinaInteira: 'd',
      cards: [card('c', { topico: '' })], disciplinaDoBaralho: () => idDaDisciplina('cardio', dicionario),
    });
    expect(ids(achados)).toEqual(['c']);
  });

  it('card ligado à anotação vem primeiro, mesmo de outro assunto', () => {
    const achados = cardsRelacionados({
      ...base, notas: [nota()], refs: [ref('outro')],
      escopo: escopoDaNota(nota(), dicionario), cards, disciplinaDoBaralho: semDisciplina,
    });
    expect(ids(achados)).toEqual(['outro', 'sub']);
  });

  it('na ficha, o recusado não volta; ref de outra conta é ignorada', () => {
    const achados = cardsRelacionados({
      ...base, notas: [nota()], respeitarRecusas: true,
      refs: [ref('sub', { estado: 'recusada' }), ref('outro', { user_id: 'u2' })],
      escopo: escopoDaNota(nota(), dicionario), cards, disciplinaDoBaralho: semDisciplina,
    });
    expect(achados).toEqual([]);
  });
});

describe('erros deste assunto', () => {
  const erros = [erro('a'), erro('b', { topic: 'Asma' }), erro('c', { user_id: 'u2' }), erro('e', { discipline_id: 'd2' })];

  it('seleciona pelo tópico, disciplina e usuário', () => {
    const achados = errosRelacionados({ ...base, escopo: escopoDoAssunto(dicionario, 'topico', 't'), erros });
    expect(ids(achados)).toEqual(['a']);
  });

  it('inclui o erro criado pela anotação, salvo se a ligação foi recusada', () => {
    const notas = [nota({ erro_id: 'b' })];
    const escopo = escopoDoConceito(['inexistente']);
    expect(ids(errosRelacionados({ ...base, notas, escopo, erros }))).toEqual(['b']);
    const refs = [ref('b', { ref_tipo: 'erro', estado: 'recusada' })];
    expect(errosRelacionados({ ...base, notas, refs, escopo, erros })).toEqual([]);
  });
});

describe('criar card desta nota', () => {
  it('só monta o texto inicial; a nota continua igual', () => {
    const original = nota();
    const copia = JSON.parse(JSON.stringify(original));
    expect(rascunhoDoCard(original.texto)).toEqual({ frente: 'Tiazídicos', verso: 'Reduzem a pressão.' });
    expect(rascunhoDoCard(original.texto, 'Diurético tiazídico').frente).toBe('Diurético tiazídico');
    expect(subBaralhoDaNota(original, dicionario)).toBe('Diuréticos');
    expect(original).toEqual(copia);
  });

  it('nota de uma linha deixa a pergunta para ela escrever', () => {
    expect(rascunhoDoCard('## [[Furosemida]] causa hipocalemia')).toEqual({ frente: '', verso: 'Furosemida causa hipocalemia' });
  });
});
