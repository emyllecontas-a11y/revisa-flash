import { describe, expect, it } from 'vitest';
import { conceitosDaFicha, idLink, ligacoesVisiveis, type LinkSalvo } from './analise';
import { escolherCandidatas } from './candidatas';
import { gerarChaveConceito } from './conceitos';

const link = (mudancas: Partial<LinkSalvo> = {}): LinkSalvo => ({
  id: '1', user_id: 'u1', nota_a: 'a', nota_b: 'b', conceito: '', tipo: 'causa_de', registro: 'sugestao',
  estado: 'sugerida', confianca: 0.9, hash_a: 'ha', hash_b: 'hb', created_at: '1', updated_at: '1',
  is_deleted: false, ...mudancas,
});
const hashes = new Map([['a', 'ha'], ['b', 'hb']]);
const decisao = (estado: 'aceita' | 'recusada') => link({ id: '2', registro: 'decisao', estado, updated_at: '2' });

describe('ligações da IA', () => {
  it('aparecem dos dois lados, com o texto inverso', () => {
    expect(ligacoesVisiveis('a', [link()], hashes)[0]).toMatchObject({ rotulo: 'Causa', aceita: false });
    expect(ligacoesVisiveis('b', [link()], hashes)[0]).toMatchObject({ rotulo: 'É causada por' });
  });

  it('recusa vence sugestão, mesmo que ela chegue depois', () => {
    expect(ligacoesVisiveis('a', [decisao('recusada'), link({ updated_at: '9' })], hashes)).toEqual([]);
  });

  it('texto mudado esconde a sugestão e sinaliza a aceita', () => {
    const mudou = new Map([['a', 'novo'], ['b', 'hb']]);
    expect(ligacoesVisiveis('a', [link()], mudou)).toEqual([]);
    expect(ligacoesVisiveis('a', [link(), decisao('aceita')], mudou)[0]).toMatchObject({ aceita: true, textoMudou: true });
  });

  it('confiança baixa e ficha excluída não aparecem', () => {
    expect(ligacoesVisiveis('a', [link({ confianca: 0.3 })], hashes)).toEqual([]);
    expect(ligacoesVisiveis('a', [link()], new Map([['a', 'ha']]))).toEqual([]);
  });

  it('tipo sem direção tem o mesmo id nos dois sentidos', async () => {
    expect(await idLink('u1', 'a', 'b', 'sugestao', 'contraste')).toBe(await idLink('u1', 'b', 'a', 'sugestao', 'contraste'));
    expect(await idLink('u1', 'a', 'b', 'sugestao', 'causa_de')).not.toBe(await idLink('u1', 'b', 'a', 'sugestao', 'causa_de'));
  });

  it('conceito recusado some', () => {
    const analise = {
      id: 'x', user_id: 'u1', nota_id: 'a', hash_texto: 'ha', versao: 1, created_at: '1', updated_at: '1',
      is_deleted: false, conceitos: [{ chave: 'losartana', nomeOriginal: 'Losartana', sinonimos: [], amplos: [] }],
    };
    const recusa = link({ tipo: 'conceito_recusado', nota_b: '', conceito: 'losartana', registro: 'decisao' });
    expect(conceitosDaFicha('a', [analise], [], hashes)).toHaveLength(1);
    expect(conceitosDaFicha('a', [analise], [recusa], hashes)).toEqual([]);
  });
});

describe('candidatas e chaves', () => {
  it('põe cada palavra no singular e sem acento', () => {
    expect(gerarChaveConceito('Reações Adversas')).toBe('reacao adversa');
  });

  it('escolhe no máximo 8, conceito em comum primeiro', () => {
    const ficha = (id: string, chaves: string[] = []) => ({ id, texto: 'pressao arterial elevada', chaves, assuntos: [] });
    const outras = Array.from({ length: 12 }, (_, i) => ficha(`n${i}`));
    const ids = escolherCandidatas(ficha('alvo', ['x']), [...outras, ficha('z', ['x'])]);
    expect(ids).toHaveLength(8);
    expect(ids[0]).toBe('z');
  });
});
