// Separa o que já está ligado do que é só sugestão. Função pura: não altera nada.
import type { StudyNote } from '@/services/notas/tipos';
import type { AlvoDaRef, RefSalva } from './tipos';

export interface NotaLigada {
  nota: StudyNote;
  /** null = ligada pelo próprio Caderno de Erros (não se desfaz aqui). */
  refId: string | null;
}

export function separarPorRefs(
  userId: string,
  alvo: AlvoDaRef,
  sugeridas: StudyNote[],
  refs: RefSalva[],
  notas: StudyNote[],
): { ligadas: NotaLigada[]; sugestoes: StudyNote[] } {
  const decisoes = new Map(
    refs
      .filter((r) => r.user_id === userId && r.ref_tipo === alvo.tipo && r.ref_id === alvo.id)
      .filter((r) => r.registro === 'decisao' && !r.is_deleted)
      .map((r) => [r.nota_id, r]),
  );
  const ligadas: NotaLigada[] = [];
  for (const nota of notas) {
    if (nota.user_id !== userId || nota.is_deleted || nota.conflito_de) continue;
    const decisao = decisoes.get(nota.id);
    if (decisao?.estado === 'aceita') ligadas.push({ nota, refId: decisao.id });
    else if (!decisao && alvo.tipo === 'erro' && nota.erro_id === alvo.id) ligadas.push({ nota, refId: null });
  }
  const jaLigadas = new Set(ligadas.map((l) => l.nota.id));
  return {
    ligadas,
    sugestoes: sugeridas.filter((n) => !jaLigadas.has(n.id) && decisoes.get(n.id)?.estado !== 'recusada'),
  };
}
