// Antes de sair da conta: envia o que falta e só apaga do aparelho o que já está no servidor.
import { cancelarSync, chaveCursor, sincronizarNotas, TABELAS } from './notasSync';
import { TABELAS_ZETTEL } from './syncZettel';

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

/** Decisões que ainda não foram enviadas. */
async function decisoesPendentes(userId: string): Promise<number> {
  const { getDb } = await import('@/lib/db');
  const db: any = await getDb();
  const listas = await Promise.all(
    ['study_note_links', 'study_note_refs'].map((t) => db[t].find({ selector: { user_id: userId } }).exec()),
  );
  return listas.flat().filter((l: any) => l.registro === 'decisao' && !l.server_updated_at).length;
}

/** Ao sair, só fica no aparelho a decisão que ainda não tem cópia no servidor. */
async function apagarZettelLocal(userId: string, incluirDecisoes: boolean) {
  const { getDb } = await import('@/lib/db');
  const db: any = await getDb();
  for (const t of TABELAS_ZETTEL) {
    for (const doc of await db[t].find({ selector: { user_id: userId } }).exec()) {
      if (incluirDecisoes || doc.registro !== 'decisao' || doc.server_updated_at) await doc.remove();
    }
  }
  localStorage.removeItem(`revisaflash_ia_notas_pausa_${userId}`);
  if (incluirDecisoes) localStorage.removeItem(`revisaflash_ia_notas_${userId}`);
}

export async function apagarNotasLocais(userId: string, opcoes: { contaExcluida?: boolean } = {}) {
  cancelarSync();
  for (const doc of await documentos(userId)) await doc.remove();
  for (const t of [...TABELAS, ...TABELAS_ZETTEL]) localStorage.removeItem(chaveCursor(t, userId));
  await apagarZettelLocal(userId, !!opcoes.contaExcluida);
}

const reais: FontesSaida = {
  sincronizar: sincronizarNotas,
  pendentes: async (userId) =>
    (await documentos(userId)).filter((d) => d.pendente).length + (await decisoesPendentes(userId)),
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
  const [notas, apelidos, analises, links, refs] = await Promise.all(
    [...TABELAS, ...TABELAS_ZETTEL].map(async (t) =>
      (await db[t].find({ selector: { user_id: userId } }).exec()).map((d: any) => d.toJSON()),
    ),
  );
  return { study_notes: notas, study_note_aliases: apelidos, study_note_analises: analises, study_note_links: links, study_note_refs: refs };
}

export async function apagarNotasDoServidor(userId: string): Promise<boolean> {
  try {
    const { getSupabaseWithToken } = await import('@/lib/supabaseClient');
    const sb = await getSupabaseWithToken();
    for (const t of [...TABELAS, ...TABELAS_ZETTEL]) {
      const { error } = await sb.from(t).delete().eq('user_id', userId);
      if (error) return false;
    }
    return true;
  } catch {
    return false;
  }
}
