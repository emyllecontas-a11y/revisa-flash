// Lê os grifos dos PDFs ligados ao tópico (ou aos tópicos da disciplina). Só leitura.
import { getDb } from '@/lib/db';
import { grifosComoNotas, type Grifo } from '@/lib/grifos';
import type { AlvoDoCaderno } from '@/services/cadernoDoAssuntoService';
import type { StudyNote } from '@/services/notas/tipos';

export async function carregarGrifos({ userId, tipo, assuntoId }: AlvoDoCaderno): Promise<StudyNote[]> {
  if (tipo === 'subtopico') return []; // o PDF é ligado ao tópico, não ao subtópico
  const db: any = await getDb();
  const meus = async (tabela: string) =>
    (await db[tabela].find({ selector: { user_id: userId } }).exec()).map((d: any) => d.toJSON());
  const topicos = new Set<string>(
    tipo === 'topico' ? [assuntoId] : (await meus('topics')).filter((t: any) => t.discipline_id === assuntoId).map((t: any) => t.id),
  );
  const nomes = new Map<string, string>(
    (await meus('files')).filter((f: any) => topicos.has(f.topico_id)).map((f: any) => [f.id, f.nome]),
  );
  return grifosComoNotas((await meus('pdf_highlights')) as Grifo[], nomes);
}
