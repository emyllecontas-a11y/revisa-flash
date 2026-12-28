import { RxDatabase } from 'rxdb';

export async function persistirLigacao(db: RxDatabase, link: any) {
  // Implementação simplificada para o relatório
  return await db.study_note_links.upsert(link);
}

export async function persistirAnalise(db: RxDatabase, analise: any) {
  return await db.study_note_analises.upsert(analise);
}
