// Antes de sair da conta: envia o que falta e só apaga do aparelho o que já está no servidor.
import { cancelarSync, chaveCursor, sincronizarNotas, TABELAS } from './notasSync';

export interface FontesSaida {
  sincronizar(userId: string): Promise<unknown>;
  pendentes(userId: string): Promise<number>;
  apagar(userId: string): Promise<void>;
}

async function documentos(userId: string): Promise<any[]> {
  const { getDb } = await import('@/lib/db');
  const db: any = await getDb();
  const listas = await Promise.all(TABELAS.map((t) => db[t].find({ selector: { user_id: userId } }).exec()));
  return listas.flat();
}

export async function apagarNotasLocais(userId: string) {
  cancelarSync();
  for (const doc of await documentos(userId)) await doc.remove();
  for (const t of TABELAS) localStorage.removeItem(chaveCursor(t, userId));
}

const reais: FontesSaida = {
  sincronizar: sincronizarNotas,
  pendentes: async (userId) => (await documentos(userId)).filter((d) => d.pendente).length,
  apagar: apagarNotasLocais,
};

/** true = pode sair. "perguntar" só é chamado quando há anotações não enviadas. */
export async function prepararSaidaDasNotas(
  userId: string,
  perguntar: (quantidade: number) => Promise<boolean>,
  fontes: FontesSaida = reais,
  limiteMs = 10_000,
): Promise<boolean> {
  try {
    await Promise.race([fontes.sincronizar(userId), new Promise((r) => setTimeout(r, limiteMs))]);
    const quantidade = await fontes.pendentes(userId);
    if (quantidade) return perguntar(quantidade);
    await fontes.apagar(userId);
  } catch {
    // sem acesso ao banco local: nada é apagado e a saída continua
  }
  return true;
}

export async function exportarNotas(userId: string) {
  const { getDb } = await import('@/lib/db');
  const db: any = await getDb();
  const [notas, apelidos] = await Promise.all(
    TABELAS.map(async (t) => (await db[t].find({ selector: { user_id: userId } }).exec()).map((d: any) => d.toJSON())),
  );
  return { study_notes: notas, study_note_aliases: apelidos };
}

export async function apagarNotasDoServidor(userId: string): Promise<boolean> {
  try {
    const { getSupabaseWithToken } = await import('@/lib/supabaseClient');
    const sb = await getSupabaseWithToken();
    for (const t of TABELAS) {
      const { error } = await sb.from(t).delete().eq('user_id', userId);
      if (error) return false;
    }
    return true;
  } catch {
    return false;
  }
}
