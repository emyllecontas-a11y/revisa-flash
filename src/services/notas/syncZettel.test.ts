// Dois aparelhos falsos e um servidor falso: nada de rede.
import { describe, expect, it } from 'vitest';
import { sincronizarTabela, type Local, type Remoto } from './motorDeSync';
import { localZettel } from './syncZettel';

function aparelho() {
  const docs = new Map<string, any>();
  const base: Local = {
    listar: async (u) => [...docs.values()].filter((d) => d.user_id === u).map((d) => ({ ...d })),
    alterar: async (id, fn) => {
      const atual = docs.get(id);
      const novo = fn(atual ? { ...atual } : null);
      if (novo) docs.set(id, { ...atual, ...novo });
    },
  };
  let cursor: string | null = null;
  const sincronizar = (remoto: Remoto) =>
    sincronizarTabela({
      userId: 'u', local: localZettel(base), remoto, guardarCopia: false,
      cursor: { ler: () => cursor, gravar: (v) => (cursor = v) },
    });
  return { docs, sincronizar };
}

function servidor() {
  const linhas = new Map<string, any>();
  let relogio = 0;
  const carimbar = (l: any) => ({ ...l, server_updated_at: new Date(Date.UTC(2026, 0, 1, 0, 0, ++relogio)).toISOString() });
  const remoto: Remoto = {
    inserir: async (l: any) => {
      if (linhas.has(l.id)) return { duplicada: true };
      linhas.set(l.id, carimbar(l));
      return { linha: linhas.get(l.id) };
    },
    atualizar: async (id, base, l) => {
      if (linhas.get(id)?.server_updated_at !== base) return null;
      linhas.set(id, carimbar(l));
      return linhas.get(id);
    },
    buscar: async (id) => linhas.get(id) ?? null,
    listarDesde: async () => [...linhas.values()],
  };
  return { linhas, remoto };
}

const decisao = (estado: string, quando: string) => ({
  id: 'x', user_id: 'u', estado, updated_at: quando, is_deleted: false,
});

describe('sincronização das ligações', () => {
  it('leva a decisão para o outro aparelho', async () => {
    const s = servidor();
    const [a, b] = [aparelho(), aparelho()];
    a.docs.set('x', decisao('aceita', '1'));
    await a.sincronizar(s.remoto);
    await b.sincronizar(s.remoto);
    expect(b.docs.get('x').estado).toBe('aceita');
    expect(s.linhas.get('x')).not.toHaveProperty('pendente');
    expect(s.linhas.get('x')).not.toHaveProperty('rev_local');
  });

  it('envia uma mudança feita depois', async () => {
    const s = servidor();
    const [a, b] = [aparelho(), aparelho()];
    a.docs.set('x', decisao('aceita', '1'));
    await a.sincronizar(s.remoto);
    // como no app: regravar tira a data do servidor
    a.docs.set('x', decisao('recusada', '2'));
    await a.sincronizar(s.remoto);
    await b.sincronizar(s.remoto);
    expect(b.docs.get('x').estado).toBe('recusada');
  });
});
