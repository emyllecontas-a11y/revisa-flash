// src/services/topicService.ts

import { getDb } from '@/lib/db';
import { uid, gerenciarRevisao } from '@/utils/helpers';
import { parseLocalDate } from '@/utils/date';
import { enviar, type Operacao } from './revisaoService';

/**
 * Atualiza o status de um tópico e gerencia as revisões (DSM-30)
 * Agora aceita studyDate para calcular as revisões a partir da data informada.
 */
export async function updateTopicStatusAndRevisions(
  topicId: string,
  newStatus: string,
  userId: string,
  studyDate?: string // 🔥 NOVO: data do estudo (formato YYYY-MM-DD ou ISO)
) {
  console.log('🔍 [topicService] Iniciando com:', { topicId, newStatus, userId, studyDate });

  if (!topicId || !userId) {
    console.error('❌ [topicService] Parâmetros inválidos');
    return;
  }

  try {
    const db = await getDb();
    console.log('📦 [topicService] Banco obtido.');

    // 1. Buscar tópico
    const doc = await db.topics.findOne({ selector: { id: topicId } }).exec();
    if (!doc) {
      console.error('❌ [topicService] Tópico não encontrado');
      return;
    }
    const topicoData = doc.toJSON();
    console.log('📄 [topicService] Tópico encontrado:', topicoData);

    // 🔥 Define a data base: se studyDate for fornecido, usa ela; senão, usa hoje
    const baseDate = studyDate ? parseLocalDate(studyDate) : new Date();
    const now = new Date().toISOString(); // momento real da gravação (usado na sincronização)
    const dataEstudoIso = baseDate.toISOString();
    console.log(`📅 [topicService] Data base para revisões: ${dataEstudoIso}`);

    // 2. ATUALIZAR STATUS NO RxDB (SEMPRE)
    await doc.patch({
      status: newStatus,
      updated_at: now,
    });
    console.log(`✅ [topicService] Status atualizado localmente para "${newStatus}"`);

    // 3. Buscar nome da disciplina
    const disciplinaName = topicoData.discipline_id
      ? await getDisciplineNameById(topicoData.discipline_id, userId)
      : 'Disciplina';

    // 4. GERENCIAR REVISÕES (SEMPRE LOCAL)
    let existingRevisoes: any[] = [];
    try {
      const existingDocs = await db.revisoes.find({
        selector: { user_id: userId, topico_id: topicId, isDeleted: { $ne: true } },
      }).exec();
      existingRevisoes = existingDocs.map((d: any) => d.toJSON());
    } catch (findError) {
      console.warn('⚠️ Erro ao buscar revisões existentes, continuando sem elas:', findError);
      existingRevisoes = [];
    }

    // 🔥 Passa a data base para o gerenciador
    const novasRevisoes = gerenciarRevisao(
      topicId,
      topicoData.name,
      disciplinaName,
      newStatus,
      existingRevisoes,
      baseDate // <-- data base para cálculos
    );

    // Remover revisões antigas que não estão mais na lista (local)
    const novosIds = novasRevisoes.map((r: any) => r.id);
    const existingDocs = await db.revisoes.find({
      selector: { user_id: userId, topico_id: topicId, isDeleted: { $ne: true } },
    }).exec();
    for (const doc of existingDocs) {
      if (!novosIds.includes(doc.id)) {
        await doc.patch({ isDeleted: true, updated_at: now });
        console.log(`🗑️ [topicService] Revisão ${doc.id} removida localmente.`);
      }
    }

    // Salvar revisões no RxDB (sempre)
    const revisoesParaSalvar: any[] = [];
    for (const rev of novasRevisoes) {
      const topicoIdFinal = rev.topicoId || topicId;
      const topicNameFinal = rev.topicoNome || topicoData.name;
      const disciplineFinal = rev.disciplina || disciplinaName;
      const reviewLevelFinal = rev.reviewLevel || 1;
      const nextReviewDateFinal = rev.nextReviewDate || new Date(baseDate.getTime() + 86400000).toISOString();
      const lastStudyDateFinal = rev.lastStudyDate || dataEstudoIso;

      const existingDoc = existingDocs.find((d: any) => d.id === rev.id);
      if (existingDoc) {
        await existingDoc.patch({
          review_level: reviewLevelFinal,
          nextReviewDate: nextReviewDateFinal,
          lastStudyDate: lastStudyDateFinal,
          completedAt: rev.completedAt || null,
          updated_at: now,
        });
        console.log(`✏️ [topicService] Revisão ${rev.id} atualizada localmente.`);
      } else {
        const newRevisao = {
          id: rev.id,
          user_id: userId,
          topico_id: topicoIdFinal,
          topicName: topicNameFinal,
          discipline: disciplineFinal,
          review_level: reviewLevelFinal,
          nextReviewDate: nextReviewDateFinal,
          lastStudyDate: lastStudyDateFinal,
          completedAt: rev.completedAt || null,
          createdAt: rev.createdAt || now,
          updated_at: now,
        };
        await db.revisoes.insert(newRevisao);
        console.log(`➕ [topicService] Revisão ${rev.id} criada localmente.`);
        revisoesParaSalvar.push(newRevisao);
      }
    }

    console.log(`✅ [topicService] ${revisoesParaSalvar.length} revisões salvas localmente.`);

    // Envia ao Supabase conferindo o erro de cada gravação; o que falhar vai para a fila offline
    const operacoes: Operacao[] = [
      { tipo: 'update', tabela: 'topics', dados: { id: topicId, status: newStatus, updated_at: now } },
    ];
    for (const rev of novasRevisoes) {
      const dados = {
        id: rev.id,
        user_id: userId,
        topico_id: rev.topicoId || rev.topico_id || topicId,
        topicName: rev.topicoNome || rev.topicName || topicoData.name,
        discipline: rev.disciplina || rev.discipline || disciplinaName,
        review_level: rev.reviewLevel || 1,
        nextReviewDate: rev.nextReviewDate || new Date(baseDate.getTime() + 86400000).toISOString(),
        lastStudyDate: rev.lastStudyDate || dataEstudoIso,
        completedAt: rev.completedAt || null,
        createdAt: rev.createdAt || now,
        updated_at: now,
      };
      const jaExiste = existingDocs.some((d: any) => d.id === rev.id);
      operacoes.push({ tipo: jaExiste ? 'update' : 'create', tabela: 'revisoes', dados });
    }
    for (const doc of existingDocs) {
      if (!novosIds.includes(doc.id)) operacoes.push({ tipo: 'update', tabela: 'revisoes', dados: { id: doc.id, isDeleted: true, updated_at: now } });
    }
    await enviar(operacoes);

    console.log('✅ [topicService] Tópico e revisões atualizados com sucesso!');

  } catch (error) {
    console.error('❌ [topicService] Erro geral:', error);
  }
}

/**
 * Busca o nome da disciplina pelo ID (apenas local)
 */
async function getDisciplineNameById(disciplineId: string, userId: string): Promise<string> {
  try {
    const db = await getDb();
    // findOne(id) e não findOne({ selector: { id, ... } }): no RxDB 14.0.0 + Dexie juntar o id com outro campo dá DataError do IDBKeyRange.
    const found = await db.disciplines.findOne(disciplineId).exec();
    const doc = found && found.toJSON().user_id === userId ? found : null;
    if (doc) {
      const data = doc.toJSON();
      return data.name || 'Disciplina';
    }
  } catch (e) {
    console.warn('⚠️ Erro ao buscar nome da disciplina:', e);
  }
  return 'Disciplina';
}