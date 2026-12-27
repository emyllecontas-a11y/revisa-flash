// De onde vêm as pistas de contexto quando não há tela de assunto aberta. Funções puras.
import type { PistasDeContexto } from './reconhecerAssuntos';

export interface Sessao { status: 'idle' | 'running' | 'paused'; discipline: string; topic: string }
export interface Origem { topicId?: string | null }
export interface EventoDaAgenda {
  startTime: string;
  endTime: string;
  status?: string;
  activityType?: string;
  topicId?: string | null;
  topicName?: string | null;
  discipline?: string | null;
}

/** Sessão parada não diz nada: a origem guardada é ignorada. */
export function pistasDaSessao(sessao: Sessao, origem: Origem | null): PistasDeContexto | null {
  if (sessao.status === 'idle' || !(sessao.discipline || sessao.topic)) return null;
  // resolverContexto descarta o topicId se ele for de outra disciplina
  return { disciplinaNome: sessao.discipline, topicoId: origem?.topicId, topicoNome: sessao.topic };
}

export function pistasDaAgenda(eventos: EventoDaAgenda[], horaAgora: string): PistasDeContexto | null {
  const e = eventos.find(
    (x) => x.activityType !== 'break' && x.status === 'pending' && x.startTime <= horaAgora && horaAgora < x.endTime,
  );
  return e ? { disciplinaNome: e.discipline, topicoId: e.topicId, topicoNome: e.topicName } : null;
}
