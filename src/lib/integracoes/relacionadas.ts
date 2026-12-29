// Notas relacionadas ao que está na tela. Função pura: só lê o que recebe e não altera nada.
import { reconhecer, resolverContexto, type Assunto } from '@/lib/notas/reconhecerAssuntos';
import type { StudyNote } from '@/services/notas/tipos';

export interface AssuntoDaTela {
  disciplinaId?: string | null;
  disciplinaNome?: string | null;
  topicoNome?: string | null;
  subtopicoNome?: string | null;
  /** Texto da questão ou do erro: assuntos citados nele também contam. */
  texto?: string | null;
  erroId?: string | null;
}

/**
 * Ordem: nota deste erro > a nota cita o assunto > subtópico > tópico.
 * Só a disciplina em comum não liga.
 */
export function notasRelacionadas(
  userId: string,
  tela: AssuntoDaTela,
  notas: StudyNote[],
  dicionario: Assunto[],
): StudyNote[] {
  const disciplinaNome =
    tela.disciplinaNome ??
    dicionario.find((a) => a.tipo === 'disciplina' && a.id === tela.disciplinaId)?.nome;
  const resolver = (topicoNome?: string | null, subtopicoNome?: string | null) =>
    resolverContexto({ disciplinaNome, topicoNome, subtopicoNome }, dicionario);
  const contexto = resolver(tela.topicoNome, tela.subtopicoNome) ?? resolver();

  const alvos = new Set<string>();
  if (contexto?.alvo) alvos.add(contexto.alvo.id);
  const doTopico = resolver(tela.topicoNome)?.alvo;
  if (doTopico) alvos.add(doTopico.id);
  if (tela.texto) {
    for (const v of reconhecer(tela.texto, dicionario, contexto)) {
      if (v.origem === 'texto' && !v.sugestao) alvos.add(v.alvo_id);
    }
  }
  for (const a of dicionario) if (a.tipo === 'disciplina') alvos.delete(a.id);
  // Sem subtópico definido na tela, os subtópicos do tópico também valem
  if (!tela.subtopicoNome) {
    for (const a of dicionario) if (a.tipo === 'subtopico' && a.topicoId && alvos.has(a.topicoId)) alvos.add(a.id);
  }

  const pontos = (n: StudyNote) => {
    if (tela.erroId && n.erro_id === tela.erroId) return 4;
    let melhor = 0;
    for (const v of n.vinculos) {
      if (v.sugestao || !alvos.has(v.alvo_id)) continue;
      melhor = Math.max(melhor, v.origem === 'texto' ? 3 : v.tipo === 'subtopico' ? 2 : 1);
    }
    return melhor;
  };

  return notas
    .filter((n) => n.user_id === userId && !n.is_deleted && !n.conflito_de && n.texto.trim())
    .map((nota) => ({ nota, p: pontos(nota) }))
    .filter((x) => x.p > 0)
    .sort((a, b) => b.p - a.p || b.nota.updated_at.localeCompare(a.nota.updated_at))
    .map((x) => x.nota);
}
