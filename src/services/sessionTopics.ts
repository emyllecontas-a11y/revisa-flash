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
