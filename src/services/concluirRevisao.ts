// Conclusão de revisão com "Desfazer". Usada pelo Calendário e pela tela /revisar.
import { getDb } from '@/lib/db';
import { comDesfazer, type Alvo } from './desfazerService';
import { concluirRevisaoTopico } from './revisaoService';
import { concluirRevisaoSubtopico } from './subtopicService';

export interface RevisaoAConcluir {
  id: string;
  kind: 'topico' | 'subtopico';
  /** Id do tópico ou subtópico. */
  assuntoId: string;
  topicName: string;
  review_level: number;
}

export async function concluirRevisaoComDesfazer(rev: RevisaoAConcluir, userId: string) {
  let alvos: Alvo[];
  if (rev.kind === 'topico') {
    alvos = [{ tabela: 'revisoes', selector: { topico_id: rev.assuntoId } }, { tabela: 'topics', selector: { id: rev.assuntoId } }];
  } else {
    const banco: any = await getDb();
    const sub = await banco.subtopicos.findOne({ selector: { id: rev.assuntoId } }).exec();
    alvos = [{ tabela: 'revisoes_subtopico', selector: { subtopico_id: rev.assuntoId } }, { tabela: 'subtopicos', selector: { id: rev.assuntoId } }];
    if (sub) alvos.push({ tabela: 'topics', selector: { id: sub.get('topico_id') } });
  }
  return comDesfazer(`rev:${rev.id}`, `${rev.topicName} (D${rev.review_level})`, alvos, () =>
    rev.kind === 'topico' ? concluirRevisaoTopico(rev.id, userId) : concluirRevisaoSubtopico(rev.id, userId),
  );
}
