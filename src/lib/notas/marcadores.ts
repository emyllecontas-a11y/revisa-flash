// Regras dos marcadores das anotações. Funções puras.
import type { StudyNote } from '@/services/notas/tipos';
import type { Assunto } from './reconhecerAssuntos';

export type Marcador = 'duvida' | 'errei' | 'importante' | 'tarefa';
const TODOS: Marcador[] = ['duvida', 'errei', 'importante', 'tarefa'];

const FALADO = /^\s*(d[úu]vida|importante|errei|tarefa)(?![\p{L}\p{N}])/iu;

/** Marcador dito no começo da frase ("dúvida: ..."). No meio da frase não conta. */
export function marcadorFalado(texto: string): Marcador | null {
  const palavra = texto.match(FALADO)?.[1].toLowerCase();
  if (!palavra) return null;
  return palavra.endsWith('vida') ? 'duvida' : (palavra as Marcador);
}

/** Liga ou desliga. Ao desligar, limpa o estado; erro_id fica, para não enviar duas vezes. */
export function alternarMarcador(nota: StudyNote, marcador: Marcador): Partial<StudyNote> {
  if (!nota.marcadores.includes(marcador)) return { marcadores: [...nota.marcadores, marcador] };
  const marcadores = nota.marcadores.filter((m) => m !== marcador);
  if (marcador === 'duvida') return { marcadores, duvida_resolvida_em: null };
  if (marcador === 'tarefa') return { marcadores, tarefa_prazo: null, tarefa_feita_em: null };
  return { marcadores };
}

const temAberto = (n: StudyNote, m: Marcador, concluidas: boolean) =>
  n.marcadores.includes(m) &&
  (concluidas || !((m === 'duvida' && n.duvida_resolvida_em) || (m === 'tarefa' && n.tarefa_feita_em)));

/** Sem filtro, mostra tudo. Com filtros, basta ter um deles. */
export function passaNoFiltro(n: StudyNote, selecionados: Marcador[], concluidas: boolean): boolean {
  return selecionados.length === 0 || selecionados.some((m) => temAberto(n, m, concluidas));
}

export function contarMarcadores(notas: StudyNote[], concluidas: boolean): Record<Marcador | 'todas', number> {
  const contar = (m: Marcador) => notas.filter((n) => temAberto(n, m, concluidas)).length;
  return { todas: notas.length, ...(Object.fromEntries(TODOS.map((m) => [m, contar(m)])) as Record<Marcador, number>) };
}

/** Abertas sem prazo ou com prazo até hoje; as mais atrasadas primeiro. */
export function tarefasDoDia(notas: StudyNote[], hoje: string) {
  return notas
    .filter((n) => !n.is_deleted && temAberto(n, 'tarefa', false) && (!n.tarefa_prazo || n.tarefa_prazo <= hoje))
    .sort((a, b) => (a.tarefa_prazo ?? '9999').localeCompare(b.tarefa_prazo ?? '9999'))
    .map((n) => ({
      id: n.id,
      dia: n.dia,
      texto: n.texto.trim() || 'Tarefa sem texto',
      prazo: n.tarefa_prazo,
      atrasada: !!n.tarefa_prazo && n.tarefa_prazo < hoje,
    }));
}

/** Disciplina e tópico para o Caderno de Erros. Sugestões não contam. */
export function assuntoDaNota(nota: StudyNote, dicionario: Assunto[]) {
  const achados = nota.vinculos
    .filter((v) => !v.sugestao)
    .flatMap((v) => dicionario.filter((a) => a.tipo === v.tipo && a.id === v.alvo_id));
  const alvo =
    achados.find((a) => a.tipo === 'topico') ?? achados.find((a) => a.tipo === 'subtopico') ?? achados[0];
  if (!alvo) return {};
  const topicoId = alvo.tipo === 'subtopico' ? alvo.topicoId : alvo.tipo === 'topico' ? alvo.id : undefined;
  return {
    disciplinaId: alvo.disciplinaId,
    disciplina: dicionario.find((a) => a.tipo === 'disciplina' && a.id === alvo.disciplinaId)?.nome,
    topico: dicionario.find((a) => a.tipo === 'topico' && a.id === topicoId)?.nome,
  };
}
