import { describe, expect, it, vi } from 'vitest';
import { sincronizarTabela, type Local, type Remoto } from './motorDeSync';
import { prepararSaidaDasNotas } from './prepararSaida';
import type { Sincronizavel } from './tipos';

const nota = (extra: Partial<Sincronizavel> = {}): Sincronizavel => ({
  id: 'n1', user_id: 'u', texto: 'local', vinculos: [], created_at: 'a', updated_at: 'a',
  server_updated_at: null, is_deleted: false, pendente: true, rev_local: 1, ...extra,
});

function ambiente(locais: Sincronizavel[], servidor: Sincronizavel[] = [], aoInserir?: () => void) {
  const l = new Map(locais.map((n) => [n.id, n]));
  const s = new Map(servidor.map((n) => [n.id, n]));
  let relogio = 0;
  let cursor: string | null = null;
  const carimbar = (linha: any) => {
    const nova = { ...linha, server_updated_at: new Date(Date.UTC(2026, 0, 1, 0, 0, ++relogio)).toISOString() };
    s.set(nova.id, nova);
    return nova;
  };
  const local: Local = {
    listar: async () => [...l.values()],
    alterar: async (id, fn) => {
      const n = fn(l.get(id) ?? null);
      if (n) l.set(id, n);
    },
  };
  const remoto: Remoto = {
    inserir: async (linha: any) => {
      expect(linha).not.toHaveProperty('pendente');
      expect(linha).not.toHaveProperty('rev_local');
      if (s.has(linha.id)) return { duplicada: true };
      const nova = carimbar(linha);
      aoInserir?.();
      return { linha: nova };
    },
    atualizar: async (id, base, linha) => (s.get(id)?.server_updated_at === base ? carimbar(linha) : null),
    buscar: async (id) => s.get(id) ?? null,
    listarDesde: async (_u, _d, inicio, limite) => [...s.values()].slice(inicio, inicio + limite),
  };
  const rodar = () =>
    sincronizarTabela({
      userId: 'u', local, remoto, guardarCopia: true, novoId: () => 'copia',
      cursor: { ler: () => cursor, gravar: (v) => (cursor = v) },
    });
  return { l, s, rodar };
}

const t0 = '2025-01-01T00:00:00.000Z';
const t1 = '2025-01-02T00:00:00.000Z';

describe('sincronização das notas', () => {
  it('envia nota nova', async () => {
    const a = ambiente([nota()]);
    await a.rodar();
    expect(a.s.get('n1')?.texto).toBe('local');
    expect(a.l.get('n1')?.pendente).toBe(false);
  });
  it('resposta perdida não duplica', async () => {
    const a = ambiente([nota()], [nota({ server_updated_at: t0 })]);
    await a.rodar();
    expect([a.s.size, a.l.size, a.l.get('n1')?.pendente]).toEqual([1, 1, false]);
  });
  it('conflito diferente guarda os dois textos e envia a cópia na vez seguinte', async () => {
    const a = ambiente([nota({ server_updated_at: t0 })], [nota({ texto: 'outro', server_updated_at: t1 })]);
    await a.rodar();
    expect(a.l.get('n1')?.texto).toBe('outro');
    expect(a.l.get('copia')).toMatchObject({ texto: 'local', conflito_de: 'n1', pendente: true });
    await a.rodar();
    expect(a.s.get('copia')?.texto).toBe('local');
  });
  it('conflito igual não cria cópia', async () => {
    const a = ambiente([nota({ server_updated_at: t0 })], [nota({ server_updated_at: t1 })]);
    await a.rodar();
    expect(a.l.size).toBe(1);
  });
  it('edição durante o envio continua pendente', async () => {
    const a = ambiente([nota()], [], () => a.l.set('n1', nota({ texto: 'novo', rev_local: 2 })));
    await a.rodar();
    expect(a.l.get('n1')).toMatchObject({ texto: 'novo', pendente: true });
  });
  it('recebe mais de 1.000 linhas', async () => {
    const a = ambiente([], Array.from({ length: 1005 }, (_, i) => nota({ id: `x${i}`, server_updated_at: t0 })));
    await a.rodar();
    expect(a.l.size).toBe(1005);
  });
});

describe('saída da conta', () => {
  const fontes = (n: number) => ({ sincronizar: vi.fn(async () => {}), pendentes: async () => n, apagar: vi.fn(async () => {}) });
  it('sem pendências apaga', async () => {
    const f = fontes(0);
    expect(await prepararSaidaDasNotas('u', async () => false, f)).toBe(true);
    expect(f.apagar).toHaveBeenCalled();
  });
  it('com pendências nunca apaga', async () => {
    const f = fontes(2);
    expect(await prepararSaidaDasNotas('u', async () => false, f)).toBe(false);
    expect(await prepararSaidaDasNotas('u', async () => true, f)).toBe(true);
    expect(f.apagar).not.toHaveBeenCalled();
  });
});
