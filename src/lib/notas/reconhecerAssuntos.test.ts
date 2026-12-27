import { describe, expect, it } from 'vitest';
import { atualizarVinculos, chaveVinculo, reconhecer, resolverContexto, type Assunto } from './reconhecerAssuntos';

const d = (id: string, nome: string): Assunto => ({ tipo: 'disciplina', id, nome, disciplinaId: id, apelidos: [] });
const t = (id: string, nome: string, disciplinaId: string, apelidos: string[] = []): Assunto => ({ tipo: 'topico', id, nome, disciplinaId, apelidos });

const dic: Assunto[] = [
  d('port', 'Português'), d('odo', 'Odontologia'), d('sus', 'SUS'),
  t('trans', 'Transitividade verbal', 'port'),
  t('lig', 'Verbos de ligação', 'port'),
  t('verbos', 'Verbos', 'port'),
  t('carie', 'Cárie dentária', 'odo'),
  t('anest', 'Anestésicos locais', 'odo', ['bloqueio anestésico']),
  t('atm', 'ATM', 'odo'),
  t('introP', 'Introdução', 'port'),
  t('introO', 'Introdução', 'odo'),
  t('infP', 'Inflamação', 'port'),
  t('infO', 'Inflamação', 'odo'),
];
const ctx = (tipo: 'topico' | 'disciplina', id: string, disciplinaId: string) => ({ alvo: { tipo, id }, disciplinaId });
const ids = (v: ReturnType<typeof reconhecer>) => v.map((x) => `${x.alvo_id}${x.sugestao ? '?' : ''}`).sort();
const ler = (texto: string) => ids(reconhecer(texto, dic, null));

describe('reconhecer', () => {
  it('ignora acentos, caixa e plural', () => {
    expect(ler('dificuldade na transitividade verbal')).toEqual(['trans']);
    expect(ler('TRANSITIVIDADE VERBÁL')).toEqual(['trans']);
    expect(ler('carie dentaria')).toEqual(['carie']);
    expect(ler('anestésico local')).toEqual(['anest']);
  });
  it('prefere a sequência mais longa', () => {
    expect(ler('os verbos de ligação')).toEqual(['lig']);
    expect(ler('verbo de ligação')).toEqual(['lig']);
    expect(ler('os verbos irregulares')).toEqual(['verbos']);
  });
  it('não usa correspondência parcial', () => {
    expect(ler('preciso de mais tempo')).toEqual([]);
    expect(ler('verbal')).toEqual([]);
  });
  it('sigla só em maiúsculas', () => {
    expect(ler('dor na atm')).toEqual([]);
    expect(ler('dor na ATM')).toEqual(['atm']);
  });
  it('genérica só vira sugestão com contexto da disciplina', () => {
    expect(ler('não entendi a introdução')).toEqual([]);
    expect(ids(reconhecer('não entendi a introdução', dic, ctx('disciplina', 'port', 'port')))).toEqual(['introP?', 'port']);
  });
  it('homônimos: sugere, ou resolve pelo contexto ou pela disciplina citada', () => {
    expect(ler('revi inflamação')).toEqual(['infO?', 'infP?']);
    expect(ids(reconhecer('revi inflamação', dic, ctx('disciplina', 'odo', 'odo')))).toEqual(['infO', 'odo']);
    expect(ler('inflamação em Odontologia')).toEqual(['infO', 'odo']);
  });
  it('reconhece apelido', () => {
    expect(ler('falhei no bloqueio anestésico')).toEqual(['anest']);
  });
  it('contexto vincula sem o nome e é rebaixado se o texto é de outra disciplina', () => {
    expect(ids(reconhecer('não entendi nada', dic, ctx('topico', 'trans', 'port')))).toEqual(['trans']);
    expect(ids(reconhecer('lembrar de cárie dentária', dic, ctx('topico', 'trans', 'port')))).toEqual(['carie', 'trans?']);
  });
  it('vínculo removido não volta depois de editar', () => {
    const rejeitados = [chaveVinculo({ tipo: 'topico', alvo_id: 'trans' })];
    expect(atualizarVinculos([], 'transitividade verbal de novo', dic, rejeitados)).toEqual([]);
  });
  it('ao editar, recalcula só o que veio do texto', () => {
    const atuais = [
      { tipo: 'topico' as const, alvo_id: 'trans', origem: 'texto' as const, sugestao: false },
      { tipo: 'topico' as const, alvo_id: 'atm', origem: 'manual' as const, sugestao: false },
      { tipo: 'topico' as const, alvo_id: 'ainda-nao-sincronizado', origem: 'texto' as const, sugestao: false },
    ];
    expect(ids(atualizarVinculos(atuais, 'agora cárie dentária', dic))).toEqual(['ainda-nao-sincronizado', 'atm', 'carie']);
  });
});

describe('resolverContexto', () => {
  it('usa o id do tópico quando a disciplina coincide', () => {
    expect(resolverContexto({ topicoId: 'trans', disciplinaNome: 'Português' }, dic)?.alvo?.id).toBe('trans');
  });
  it('tópico desconhecido vincula só a disciplina', () => {
    expect(resolverContexto({ disciplinaNome: 'Odontologia', topicoNome: 'Endodontia' }, dic)?.alvo?.id).toBe('odo');
  });
  it('sem pistas, ou disciplina desconhecida, não vincula', () => {
    expect(resolverContexto({}, dic)).toBeNull();
    expect(resolverContexto({ disciplinaNome: 'História', topicoNome: 'Verbos' }, dic)).toBeNull();
  });
});
