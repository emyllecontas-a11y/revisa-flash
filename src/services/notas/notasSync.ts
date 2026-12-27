// Liga o motor de sincronização ao RxDB e ao Supabase. Não usa pending_operations.
import { sincronizarTabela, type Local, type Remoto } from './motorDeSync';
import type { Sincronizavel } from './tipos';

export const TABELAS = ['study_notes', 'study_note_aliases'] as const;
export const chaveCursor = (tabela: string, userId: string) =>
  tabela === 'study_notes' ? `revisaflash_notas_cursor_${userId}` : `revisaflash_notas_cursor_${userId}_apelidos`;

export type EstadoSync = 'parado' | 'sincronizando' | 'ok' | 'falhou';
let estado: EstadoSync = 'parado';
const ouvintes = new Set<() => void>();
export const lerEstadoSync = () => estado;
export function ouvirEstadoSync(fn: () => void) {
  ouvintes.add(fn);
  return () => void ouvintes.delete(fn);
}
function mudar(novo: EstadoSync) {
  estado = novo;
  ouvintes.forEach((fn) => fn());
}

async function localDe(tabela: string): Promise<Local> {
  const { getDb } = await import('@/lib/db');
  const colecao = ((await getDb()) as any)[tabela];
  return {
    listar: async (userId) => (await colecao.find({ selector: { user_id: userId } }).exec()).map((d: any) => d.toMutableJSON()),
    alterar: async (id, fn) => {
      const doc = await colecao.findOne(id).exec();
      if (!doc) {
        const novo = fn(null);
        if (novo) await colecao.insert(novo);
        return;
      }
      await doc.incrementalModify((dados: Sincronizavel) => {
        const novo = fn(structuredClone(dados));
        return novo ? { ...dados, ...novo } : dados;
      });
    },
  };
}

async function remotoDe(tabela: string): Promise<Remoto> {
  const { getSupabaseWithToken } = await import('@/lib/supabaseClient');
  const sb = await getSupabaseWithToken();
  return {
    inserir: async (linha) => {
      const { data, error } = await sb.from(tabela).insert(linha).select().single();
      if (error?.code === '23505') return { duplicada: true };
      if (error) throw error;
      return { linha: data };
    },
    atualizar: async (id, base, linha) => {
      const { data, error } = await sb.from(tabela).update(linha).eq('id', id).eq('server_updated_at', base).select();
      if (error) throw error;
      return data?.[0] ?? null;
    },
    buscar: async (id) => {
      const { data, error } = await sb.from(tabela).select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      return data;
    },
    listarDesde: async (userId, desde, inicio, limite) => {
      let q = sb.from(tabela).select('*').eq('user_id', userId);
      if (desde) q = q.gte('server_updated_at', desde);
      const { data, error } = await q.order('server_updated_at').order('id').range(inicio, inicio + limite - 1);
      if (error) throw error;
      return data ?? [];
    },
  };
}

let emAndamento: Promise<boolean> | null = null;

/** Devolve false se falhou (sem internet, sem migração, sessão vencida). Nunca lança. */
export function sincronizarNotas(userId: string): Promise<boolean> {
  emAndamento ??= (async () => {
    mudar('sincronizando');
    try {
      for (const tabela of TABELAS) {
        await sincronizarTabela({
          userId,
          local: await localDe(tabela),
          remoto: await remotoDe(tabela),
          cursor: {
            ler: () => localStorage.getItem(chaveCursor(tabela, userId)),
            gravar: (v) => localStorage.setItem(chaveCursor(tabela, userId), v),
          },
          guardarCopia: tabela === 'study_notes',
        });
      }
      mudar('ok');
      return true;
    } catch (e: any) {
      // só o código: o conteúdo das anotações nunca vai para o console
      console.warn('[notas] sincronização falhou', e?.code ?? '');
      mudar('falhou');
      return false;
    } finally {
      emAndamento = null;
    }
  })();
  return emAndamento;
}

let timer: ReturnType<typeof setTimeout> | null = null;
let ultimoUsuario = '';

export function agendarSync(userId: string, ms = 3000) {
  ultimoUsuario = userId;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void sincronizarNotas(userId), ms);
}

export function cancelarSync() {
  if (timer) clearTimeout(timer);
  timer = null;
  ultimoUsuario = '';
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    if (ultimoUsuario) void sincronizarNotas(ultimoUsuario);
  });
}
