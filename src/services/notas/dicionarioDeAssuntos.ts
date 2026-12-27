// Catálogo usado pelo reconhecedor. Toda consulta filtra user_id.
import { getDb } from '@/lib/db';
import type { Assunto } from '@/lib/notas/reconhecerAssuntos';
import { observarApelidos, type Apelido } from './apelidosRepositorio';

export function montarDicionario(disciplinas: any[], topicos: any[], subtopicos: any[], apelidos: Apelido[]): Assunto[] {
  const vivos = (l: any[]) => l.filter((x) => x.isDeleted !== true && x.name);
  const nomes = (tipo: string, id: string) =>
    apelidos.filter((a) => a.tipo === tipo && a.alvo_id === id).map((a) => a.apelido);
  const discs: Assunto[] = vivos(disciplinas).map((x) => ({
    tipo: 'disciplina', id: x.id, nome: x.name, disciplinaId: x.id, apelidos: nomes('disciplina', x.id),
  }));
  const idsDisc = new Set(discs.map((x) => x.id));
  const tops: Assunto[] = vivos(topicos)
    .filter((x) => idsDisc.has(x.discipline_id))
    .map((x) => ({ tipo: 'topico', id: x.id, nome: x.name, disciplinaId: x.discipline_id, apelidos: nomes('topico', x.id) }));
  const porTopico = new Map(tops.map((x) => [x.id, x.disciplinaId]));
  const subs: Assunto[] = vivos(subtopicos)
    .filter((x) => porTopico.has(x.topico_id))
    .map((x) => ({
      tipo: 'subtopico', id: x.id, nome: x.name, topicoId: x.topico_id,
      disciplinaId: porTopico.get(x.topico_id)!, apelidos: nomes('subtopico', x.id),
    }));
  return [...discs, ...tops, ...subs];
}

/** Avisa de novo sempre que disciplinas, tópicos, subtópicos ou apelidos mudarem. */
export async function observarDicionario(userId: string, aoMudar: (dicionario: Assunto[]) => void) {
  const db: any = await getDb();
  const partes: (any[] | null)[] = [null, null, null, null];
  const emitir = (i: number, valor: any[]) => {
    partes[i] = valor;
    if (partes.every(Boolean)) aoMudar(montarDicionario(partes[0]!, partes[1]!, partes[2]!, partes[3] as Apelido[]));
  };
  const subs = ['disciplines', 'topics', 'subtopicos'].map((nome, i) =>
    db[nome].find({ selector: { user_id: userId } }).$.subscribe((docs: any[]) => emitir(i, docs.map((d) => d.toJSON()))),
  );
  const pararApelidos = await observarApelidos(userId, (a) => emitir(3, a));
  return () => {
    subs.forEach((s) => s.unsubscribe());
    pararApelidos();
  };
}
