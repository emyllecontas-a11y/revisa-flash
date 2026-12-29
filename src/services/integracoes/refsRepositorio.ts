// Lê e grava só study_note_refs. Nunca toca em anotações nem em cards.
import { sha256 } from '@/lib/zettel/analise';
import { idRef, type AlvoDaRef, type RefSalva } from '@/lib/integracoes/tipos';
import { agendarSync } from '@/services/notas/notasSync';

async function colecao(): Promise<any> {
  const { getDb } = await import('@/lib/db');
  return ((await getDb()) as any).study_note_refs;
}

export async function observarRefs(userId: string, aoMudar: (refs: RefSalva[]) => void) {
  const sub = (await colecao())
    .find({ selector: { user_id: userId } })
    .$.subscribe((docs: any[]) => aoMudar(docs.map((d) => d.toMutableJSON())));
  return () => sub.unsubscribe();
}

/** Só é chamada por clique da usuária. */
export async function gravarRef(
  userId: string,
  nota: { id: string; texto: string },
  alvo: AlvoDaRef,
  estado: 'aceita' | 'recusada',
  origem: RefSalva['origem'],
) {
  const agora = new Date().toISOString();
  const linha: RefSalva = {
    id: await idRef(userId, nota.id, alvo, 'decisao'),
    user_id: userId,
    nota_id: nota.id,
    ref_tipo: alvo.tipo,
    ref_id: alvo.id,
    registro: 'decisao',
    estado,
    origem,
    hash_nota: await sha256(nota.texto),
    created_at: agora,
    updated_at: agora,
    is_deleted: false,
  };
  await (await colecao()).upsert(linha);
  agendarSync(userId);
}

export async function desfazerRef(userId: string, id: string) {
  const doc = await (await colecao()).findOne(id).exec();
  if (!doc || doc.user_id !== userId) return;
  await doc.incrementalPatch({ is_deleted: true, updated_at: new Date().toISOString(), server_updated_at: null });
  agendarSync(userId);
}
