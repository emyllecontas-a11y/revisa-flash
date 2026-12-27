// Regras da página do assunto: quais notas entram, em que aba e em que dias houve estudo.
import { chaveVinculo, type Assunto } from '@/lib/notas/reconhecerAssuntos';
import { normalizar } from '@/services/studyLaunchResolver';
import { localDateStr } from '@/utils/date';
import type { StudyNote } from './tipos';

/** A disciplina reúne também os tópicos e subtópicos dela; os demais, só o próprio. */
export function chavesDoAssunto(assunto: Assunto, dicionario: Assunto[]): Set<string> {
  const itens = assunto.tipo === 'disciplina' ? dicionario.filter((a) => a.disciplinaId === assunto.id) : [assunto];
  return new Set(itens.map((a) => `${a.tipo}:${a.id}`));
}

/** Sugestão ainda não aceita não conta. */
export const notaDoAssunto = (nota: StudyNote, chaves: Set<string>) =>
  nota.vinculos.some((v) => !v.sugestao && chaves.has(chaveVinculo(v)));

export function separarPorAba(notas: StudyNote[]) {
  const com = (m: string) => notas.filter((n) => n.marcadores.includes(m));
  return {
    duvidas: com('duvida').filter((n) => !n.duvida_resolvida_em),
    erros: com('errei'),
    importantes: com('importante'),
    tarefas: com('tarefa'),
    todas: notas,
  };
}

export interface RegistroDeEstudo { date?: string; discipline?: string; topic?: string }
export interface RevisaoFeita { topico_id?: string; subtopico_id?: string; completedAt?: string | null; isDeleted?: boolean }
export type Atividade = 'estudo' | 'revisao' | 'anotacao';

const diaDe = (data: string) => (/^\d{4}-\d{2}-\d{2}$/.test(data) ? data : localDateStr(new Date(data)));

/** Os registros de estudo guardam nomes ("Tópico › Subtópico"); as revisões guardam ids. */
export function diasDeEstudo(
  assunto: Assunto,
  dicionario: Assunto[],
  registros: RegistroDeEstudo[],
  revisoes: RevisaoFeita[],
  notas: StudyNote[],
): { dia: string; atividades: Atividade[] }[] {
  const nome = (tipo: Assunto['tipo'], id?: string) => dicionario.find((a) => a.tipo === tipo && a.id === id)?.nome;
  const disciplina = normalizar(nome('disciplina', assunto.disciplinaId));
  const chaves = chavesDoAssunto(assunto, dicionario);
  const dias = new Map<string, Set<Atividade>>();
  const marcar = (dia: string, a: Atividade) => dias.set(dia, (dias.get(dia) ?? new Set<Atividade>()).add(a));

  for (const r of registros) {
    if (!r.date || normalizar(r.discipline) !== disciplina) continue;
    const [topico, sub] = (r.topic ?? '').split(' › ').map(normalizar);
    const serve =
      assunto.tipo === 'disciplina' ||
      (assunto.tipo === 'topico'
        ? topico === normalizar(assunto.nome)
        : topico === normalizar(nome('topico', assunto.topicoId)) && sub === normalizar(assunto.nome));
    if (serve) marcar(diaDe(r.date), 'estudo');
  }
  for (const r of revisoes) {
    if (!r.completedAt || r.isDeleted) continue;
    const chave = r.subtopico_id ? `subtopico:${r.subtopico_id}` : `topico:${r.topico_id}`;
    if (chaves.has(chave)) marcar(diaDe(r.completedAt), 'revisao');
  }
  for (const n of notas) marcar(n.dia, 'anotacao');

  return [...dias].sort((a, b) => b[0].localeCompare(a[0])).map(([dia, a]) => ({ dia, atividades: [...a] }));
}

export function apelidoRepetido(novo: string, existentes: string[]) {
  return existentes.some((a) => normalizar(a) === normalizar(novo));
}
