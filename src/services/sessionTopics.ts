// src/services/sessionTopics.ts
// Tópicos de uma disciplina (RxDB local), usados pela aba Sessões e pelo
// botão "Iniciar atividade" do calendário.

import { getDb } from '@/lib/db';

export interface TopicItem {
  id: string;
  name: string;
  order: number;
}

export async function loadTopicsForDiscipline(
  disciplineId: string,
  userId: string,
): Promise<TopicItem[]> {
  const db = await getDb();
  const docs = await db.topics
    .find({
      selector: {
        user_id: userId,
        discipline_id: disciplineId,
        isDeleted: { $ne: true },
      },
    })
    .exec();
  return docs
    .map((d: any) => {
      const j = d.toJSON();
      return {
        id: j.id as string,
        name: j.name as string,
        order: (j.order ?? 0) as number,
      };
    })
    .sort((a: TopicItem, b: TopicItem) => a.order - b.order);
}

export interface LinkedTopic {
  id: string;
  name: string;
  disciplineId: string;
}

/** Um tópico pelo id (o vínculo que o calendário guarda em `topicId`). null se não existir. */
export async function loadTopicById(topicId: string): Promise<LinkedTopic | null> {
  const db = await getDb();
  const doc = await db.topics.findOne({ selector: { id: topicId } }).exec();
  if (!doc) return null;
  const j = doc.toJSON() as any;
  if (j.isDeleted || !j.discipline_id) return null;
  return { id: j.id as string, name: j.name as string, disciplineId: j.discipline_id as string };
}
