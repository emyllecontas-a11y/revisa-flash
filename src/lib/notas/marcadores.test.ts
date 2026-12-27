import { describe, expect, it, vi } from 'vitest';
import { alternarMarcador, assuntoDaNota, contarMarcadores, passaNoFiltro, tarefasDoDia } from './marcadores';
import { enviarAoCaderno } from '@/services/notas/enviarAoCaderno';

const nota = (extra: any = {}): any => ({
  id: 'n', dia: '2026-01-01', texto: 'x', marcadores: [], vinculos: [], is_deleted: false,
  duvida_resolvida_em: null, tarefa_prazo: null, tarefa_feita_em: null, erro_id: null, ...extra,
});

describe('marcadores', () => {
  it('combina, desliga limpando o estado e mantém o erro enviado', () => {
    expect(alternarMarcador(nota({ marcadores: ['errei'] }), 'duvida').marcadores).toEqual(['errei', 'duvida']);
    expect(alternarMarcador(nota({ marcadores: ['tarefa'] }), 'tarefa')).toEqual({ marcadores: [], tarefa_prazo: null, tarefa_feita_em: null });
    expect(alternarMarcador(nota({ marcadores: ['errei'], erro_id: 'e' }), 'errei')).toEqual({ marcadores: [] });
  });
  it('filtra e conta, escondendo resolvidas e feitas', () => {
    const resolvida = nota({ marcadores: ['duvida'], duvida_resolvida_em: 'a' });
    expect(passaNoFiltro(resolvida, [], false)).toBe(true);
    expect(passaNoFiltro(resolvida, ['duvida'], false)).toBe(false);
    expect(passaNoFiltro(resolvida, ['duvida'], true)).toBe(true);
    expect(passaNoFiltro(nota({ marcadores: ['importante'] }), ['duvida', 'importante'], false)).toBe(true);
    expect(contarMarcadores([resolvida], false)).toMatchObject({ todas: 1, duvida: 0 });
  });
  it('tarefas do dia: sem prazo ou até hoje, abertas', () => {
    const t = (id: string, extra: any) => nota({ id, marcadores: ['tarefa'], ...extra });
    const lista = tarefasDoDia(
      [
        t('semPrazo', {}), t('hoje', { tarefa_prazo: '2026-05-10' }), t('atrasada', { tarefa_prazo: '2026-05-09' }),
        t('futura', { tarefa_prazo: '2026-05-11' }), t('feita', { tarefa_feita_em: 'a' }), t('excluida', { is_deleted: true }),
      ],
      '2026-05-10',
    );
    expect(lista.map((x) => [x.id, x.atrasada])).toEqual([['atrasada', true], ['hoje', false], ['semPrazo', false]]);
  });
  it('subtópico leva o tópico pai; sugestão não conta', () => {
    const dic: any[] = [
      { tipo: 'disciplina', id: 'd', nome: 'Português', disciplinaId: 'd' },
      { tipo: 'topico', id: 't', nome: 'Verbos', disciplinaId: 'd' },
      { tipo: 'subtopico', id: 's', nome: 'Modos', disciplinaId: 'd', topicoId: 't' },
    ];
    const v = (sugestao: boolean) => nota({ vinculos: [{ tipo: 'subtopico', alvo_id: 's', sugestao }] });
    expect(assuntoDaNota(v(false), dic)).toEqual({ disciplinaId: 'd', disciplina: 'Português', topico: 'Verbos' });
    expect(assuntoDaNota(v(true), dic)).toEqual({});
  });
});

describe('enviar ao Caderno de Erros', () => {
  const dados = { pergunta: 'p', respostaCorreta: 'r', tipo: 'memoria' as const };
  it('cria uma vez só, mesmo com clique duplo ou reenvio', async () => {
    const n = nota();
    const criarErro = vi.fn(async () => ({ id: 'e1' }));
    const portas = { ler: async () => n, criarErro, marcar: async (_: string, id: string) => void (n.erro_id = id) };
    await Promise.all([enviarAoCaderno('n', dados, portas), enviarAoCaderno('n', dados, portas)]);
    await enviarAoCaderno('n', dados, portas);
    expect(criarErro).toHaveBeenCalledTimes(1);
    expect(criarErro).toHaveBeenCalledWith(expect.objectContaining({ type: 'Memória' }));
  });
});
