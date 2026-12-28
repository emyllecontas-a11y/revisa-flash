// Único ponto que grava anotações. Toda consulta filtra user_id.
import { getDb } from '@/lib/db';
import { agendarSync } from './notasSync';
import type { StudyNote, Vinculo } from './tipos';

const colecao = async () => ((await getDb()) as any).study_notes;

export async function observarDia(userId: string, dia: string, aoMudar: (notas: StudyNote[]) => void) {
  const sub = (await colecao())
    .find({ selector: { user_id: userId, dia } })
    .$.subscribe((docs: any[]) =>
      aoMudar(
        docs
          .map((d) => d.toMutableJSON() as StudyNote)
          .filter((n) => !n.is_deleted)
          .sort((a, b) => a.ordem - b.ordem || a.created_at.localeCompare(b.created_at)),
      ),
    );
  return () => sub.unsubscribe();
}

export type ConteudoInicial = Partial<Pick<StudyNote, 'texto' | 'texto_ditado' | 'origem' | 'marcadores'>>;

/** Ordem para um bloco novo, no fim do dia. */
export async function proximaOrdem(userId: string, dia: string): Promise<number> {
  const docs = await (await colecao()).find({ selector: { user_id: userId, dia } }).exec();
  return docs.reduce((maior: number, d: any) => (d.is_deleted ? maior : Math.max(maior, d.ordem)), 0) + 1;
}

export async function criarNota(
  userId: string,
  dia: string,
  ordem: number,
  vinculos: Vinculo[] = [],
  inicial: ConteudoInicial = {},
): Promise<string> {
  const agora = new Date().toISOString();
  const nota: StudyNote = {
    id: crypto.randomUUID(), user_id: userId, dia, ordem, texto: '', texto_ditado: null, origem: 'digitado',
    marcadores: [], duvida_resolvida_em: null, tarefa_prazo: null, tarefa_feita_em: null, erro_id: null,
    vinculos, vinculos_rejeitados: [], conflito_de: null, created_at: agora, updated_at: agora,
    server_updated_at: null, is_deleted: false, pendente: true, rev_local: 1,
    ...inicial,
  };
  await (await colecao()).insert(nota);
  agendarSync(userId);
  return nota.id;
}

export type Mudancas = Partial<StudyNote> | ((atual: StudyNote) => Partial<StudyNote>);

export async function lerNota(userId: string, id: string): Promise<StudyNote | null> {
  const doc = await (await colecao()).findOne(id).exec();
  return doc && doc.user_id === userId && !doc.is_deleted ? (doc.toMutableJSON() as StudyNote) : null;
}

export async function observarNotas(userId: string, aoMudar: (notas: StudyNote[]) => void) {
  const sub = (await colecao())
    .find({ selector: { user_id: userId } })
    .$.subscribe((docs: any[]) => aoMudar(docs.map((d) => d.toMutableJSON() as StudyNote).filter((n) => !n.is_deleted)));
  return () => sub.unsubscribe();
}

export async function alterarNota(userId: string, id: string, mudancas: Mudancas): Promise<void> {
  const doc = await (await colecao()).findOne(id).exec();
  if (!doc || doc.user_id !== userId) return;
  await doc.incrementalModify((d: StudyNote) => ({
    ...d, ...(typeof mudancas === 'function' ? mudancas(d) : mudancas), updated_at: new Date().toISOString(), pendente: true, rev_local: (d.rev_local ?? 0) + 1,
  }));
  agendarSync(userId);
}

/** Muda só os vínculos, a partir do que está gravado agora. Sem diferença, não grava nada. */
export async function alterarVinculos(
  userId: string,
  id: string,
  mudar: (nota: StudyNote) => Partial<Pick<StudyNote, 'vinculos' | 'vinculos_rejeitados'>>,
): Promise<void> {
  const doc = await (await colecao()).findOne(id).exec();
  if (!doc || doc.user_id !== userId || doc.is_deleted) return;
  const atual = doc.toMutableJSON() as StudyNote;
  const nova = { ...atual, ...mudar(atual) };
  const resumo = (n: StudyNote) =>
    JSON.stringify([n.vinculos.map((v) => `${v.tipo}:${v.alvo_id}:${v.origem}:${v.sugestao}`).sort(), [...n.vinculos_rejeitados].sort()]);
  if (resumo(atual) === resumo(nova)) return;
  await alterarNota(userId, id, mudar(atual));
}
