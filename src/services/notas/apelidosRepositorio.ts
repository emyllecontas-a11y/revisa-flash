// Apelidos de assuntos. A tela para cadastrá-los vem no Prompt 7.
import { getDb } from '@/lib/db';
import { agendarSync } from './notasSync';
import type { Sincronizavel, Vinculo } from './tipos';

export interface Apelido extends Sincronizavel {
  tipo: Vinculo['tipo'];
  alvo_id: string;
  apelido: string;
}

const colecao = async () => ((await getDb()) as any).study_note_aliases;

export async function observarApelidos(userId: string, aoMudar: (apelidos: Apelido[]) => void) {
  const sub = (await colecao())
    .find({ selector: { user_id: userId } })
    .$.subscribe((docs: any[]) => aoMudar(docs.map((d) => d.toMutableJSON() as Apelido).filter((a) => !a.is_deleted)));
  return () => sub.unsubscribe();
}

export async function criarApelido(userId: string, tipo: Vinculo['tipo'], alvoId: string, apelido: string) {
  const agora = new Date().toISOString();
  await (await colecao()).insert({
    id: crypto.randomUUID(), user_id: userId, tipo, alvo_id: alvoId, apelido: apelido.trim(),
    created_at: agora, updated_at: agora, server_updated_at: null, is_deleted: false, pendente: true, rev_local: 1,
  });
  agendarSync(userId);
}

export async function excluirApelido(userId: string, id: string) {
  const doc = await (await colecao()).findOne(id).exec();
  if (!doc || doc.user_id !== userId) return;
  await doc.incrementalModify((d: Apelido) => ({
    ...d, is_deleted: true, updated_at: new Date().toISOString(), pendente: true, rev_local: (d.rev_local ?? 0) + 1,
  }));
  agendarSync(userId);
}
