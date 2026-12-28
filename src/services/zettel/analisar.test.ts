// Dados fictícios e IA falsa: nenhuma chamada de rede.
import { describe, expect, it, vi } from 'vitest';
import { analisarFicha, type DependenciasAnalise } from './analisar';
import { sha256 } from '@/lib/zettel/analise';
import type { StudyNote } from '@/services/notas/tipos';

const nota = (id: string, texto: string): StudyNote => ({
  id, user_id: 'u1', dia: '2026-12-28', ordem: 1, texto, texto_ditado: null, origem: 'digitado', marcadores: [],
  duvida_resolvida_em: null, tarefa_prazo: null, tarefa_feita_em: null, erro_id: null, vinculos: [],
  vinculos_rejeitados: [], conflito_de: null, created_at: 'c', updated_at: 'u', server_updated_at: null,
  is_deleted: false, pendente: true, rev_local: 1,
});

const a = nota('a', 'Losartana bloqueia receptor de angiotensina');
const b = nota('b', 'Receptor de angiotensina causa vasoconstrição');

const falsas = () => ({
  pedirConceitos: vi.fn<DependenciasAnalise['pedirConceitos']>(async () => ({
    tipo: 'ok', dados: [{ nome: 'Losartana', sinonimos: [], amplos: [] }],
  })),
  pedirRelacoes: vi.fn<DependenciasAnalise['pedirRelacoes']>(async () => ({
    tipo: 'ok', dados: [{ n: 1, tipo: 'complementa', sentido: 'nova_para_candidata', confianca: 0.9, justificativa: 'j' }],
  })),
  gravarAnalise: vi.fn<DependenciasAnalise['gravarAnalise']>(async () => {}),
});

const entrada = (aceitos = ['cloudflare']) => ({
  userId: 'u1', nota: a, notas: [a, b], analises: [], dicionario: [], aceitos: () => aceitos,
});

describe('analisarFicha', () => {
  it('sem consentimento: zero chamadas', async () => {
    const deps = falsas();
    expect(await analisarFicha(entrada([]), deps)).toEqual({ tipo: 'erro', codigo: 'consentimento' });
    expect(deps.pedirConceitos).not.toHaveBeenCalled();
  });

  it('mesmo texto já analisado: zero chamadas', async () => {
    const deps = falsas();
    const analise = {
      id: 'x', user_id: 'u1', nota_id: 'a', hash_texto: await sha256(a.texto), conceitos: [], versao: 1,
      created_at: 'c', updated_at: 'u', is_deleted: false,
    };
    expect(await analisarFicha({ ...entrada(), analises: [analise] }, deps)).toEqual({ tipo: 'ja_analisada' });
    expect(deps.pedirConceitos).not.toHaveBeenCalled();
  });

  it('grava sugestões sem tocar nas anotações', async () => {
    const deps = falsas();
    const antes = JSON.stringify([a, b]);
    expect(await analisarFicha(entrada(), deps)).toEqual({ tipo: 'ok', conceitos: 1, relacoes: 1 });
    expect(JSON.stringify([a, b])).toBe(antes);
    const [analise, sugestoes] = deps.gravarAnalise.mock.calls[0]!;
    expect(analise.id).toHaveLength(64);
    expect(sugestoes[0]).toMatchObject({ nota_a: 'a', nota_b: 'b', registro: 'sugestao', estado: 'sugerida' });
  });

  it('falha nas relações: nada é gravado', async () => {
    const deps = falsas();
    deps.pedirRelacoes.mockResolvedValue({ tipo: 'erro', codigo: 'limite_diario' });
    expect(await analisarFicha(entrada(), deps)).toEqual({ tipo: 'erro', codigo: 'limite_diario' });
    expect(deps.gravarAnalise).not.toHaveBeenCalled();
  });
});
