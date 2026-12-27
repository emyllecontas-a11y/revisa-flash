// Conclusão de revisão de TÓPICO (usada pela Agenda).
import { getDb } from '@/lib/db';
import { getSupabaseWithToken } from '@/lib/supabaseClient';
import { uid } from '@/utils/helpers';
import { planejarConclusao } from '@/utils/reagendarRevisoes';
import { enqueueOperation } from './queueService';

export type Operacao = { tipo: 'create' | 'update' | 'delete'; tabela: string; dados: any };

/** Envia direto ao Supabase; o que falhar vai para a fila offline. */
export async function enviar(operacoes: Operacao[]) {
  let cliente: any = null;
  try {
    cliente = await getSupabaseWithToken();
  } catch {
    cliente = null;
  }
  for (const { tipo, tabela, dados } of operacoes) {
    try {
      if (!cliente) throw new Error('sem conexão');
      const { id, ...resto } = dados;
      const { error } =
        tipo === 'create'
          ? await cliente.from(tabela).insert(dados)
          : tipo === 'update'
            ? await cliente.from(tabela).update(resto).eq('id', id)
            : await cliente.from(tabela).delete().eq('id', id);
      if (error) throw error;
    } catch {
      await enqueueOperation(tipo, tabela, dados);
    }
  }
}

export async function concluirRevisaoTopico(revisaoId: string, userId: string) {
  const db = await getDb();
  const doc = await db.revisoes.findOne({ selector: { id: revisaoId } }).exec();
  if (!doc) return null;

  const revisao = doc.toJSON() as any;
  if (revisao.completedAt || revisao.isDeleted) return null;

  const agora = new Date();
  const now = agora.toISOString();
  const docs = await db.revisoes.find({ selector: { user_id: userId, topico_id: revisao.topico_id, isDeleted: { $ne: true } } }).exec();
  const plano = planejarConclusao(docs.map((d: any) => d.toJSON()), revisaoId, agora);
  const porId = new Map<string, any>(docs.map((d: any) => [d.id, d]));
  const operacoes: Operacao[] = [];

  await doc.patch({ completedAt: now, updated_at: now });
  operacoes.push({ tipo: 'update', tabela: 'revisoes', dados: { id: revisaoId, completedAt: now, updated_at: now } });

  for (const { id, nextReviewDate } of plano.reagendar) {
    const mudanca = { nextReviewDate, lastStudyDate: now, updated_at: now };
    // busca de novo: o patch exige o documento atualizado
    const atual = await db.revisoes.findOne({ selector: { id } }).exec();
    if (!atual) continue;
    await atual.patch(mudanca);
    operacoes.push({ tipo: 'update', tabela: 'revisoes', dados: { id, ...mudanca } });
  }

  for (const id of plano.remover) {
    // Marca em vez de apagar, para os outros navegadores ficarem sabendo
    const excluida = { isDeleted: true, updated_at: now };
    await porId.get(id)?.incrementalPatch(excluida);
    operacoes.push({ tipo: 'update', tabela: 'revisoes', dados: { id, ...excluida } });
  }

  if (plano.criar) {
    const nova = {
      id: uid(), user_id: userId, topico_id: revisao.topico_id,
      topicName: revisao.topicName, discipline: revisao.discipline,
      review_level: plano.criar.nivel, nextReviewDate: plano.criar.nextReviewDate,
      lastStudyDate: now, completedAt: null, createdAt: now, updated_at: now,
    };
    await db.revisoes.insert(nova);
    operacoes.push({ tipo: 'create', tabela: 'revisoes', dados: nova });
  }

  const topicoDoc = await db.topics.findOne(revisao.topico_id).exec();
  if (topicoDoc) {
    const atual = topicoDoc.toJSON().status;
    let novo = atual;
    if (atual === 'estudando' || atual === 'nao_estudado') novo = 'revisado';
    if (plano.dominado) novo = 'dominado';
    if (novo !== atual) {
      await topicoDoc.patch({ status: novo, updated_at: now });
      operacoes.push({ tipo: 'update', tabela: 'topics', dados: { id: revisao.topico_id, status: novo, updated_at: now } });
    }
  }

  await enviar(operacoes);
  return plano;
}
