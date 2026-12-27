import type { ResumoDoDia } from '@/services/resumoDoDiaService';

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function saudacao(agora: Date): string {
  const h = agora.getHours();
  return h < 12 ? 'Bom dia!' : h < 18 ? 'Boa tarde!' : 'Boa noite!';
}

export function nadaPendente(r: ResumoDoDia): boolean {
  return !r.revisoesHoje && !r.revisoesAtrasadas && !r.aulasHoje && !r.conteudosAtrasados && !r.tarefas;
}

export function fraseDoResumo(r: ResumoDoDia, agora: Date): string {
  if (nadaPendente(r)) return 'Nada pendente para hoje.';
  const partes: string[] = [];
  if (r.revisoesHoje) partes.push(plural(r.revisoesHoje, 'revisão para hoje', 'revisões para hoje'));
  if (r.revisoesAtrasadas) partes.push(plural(r.revisoesAtrasadas, 'revisão atrasada', 'revisões atrasadas'));
  if (r.aulasHoje) partes.push(plural(r.aulasHoje, 'aula programada', 'aulas programadas'));
  if (r.conteudosAtrasados) partes.push(plural(r.conteudosAtrasados, 'conteúdo atrasado', 'conteúdos atrasados'));
  if (r.tarefas) partes.push(plural(r.tarefas, 'tarefa das anotações', 'tarefas das anotações'));
  const ultima = partes.pop()!;
  const lista = partes.length ? `${partes.join(', ')} e ${ultima}` : ultima;
  const cota =
    r.cota < r.revisoesAtrasadas
      ? ` Pelo seu limite diário, ${plural(r.cota, 'atrasada cabe', 'atrasadas cabem')} hoje.`
      : '';
  return `${saudacao(agora)} Você tem ${lista}.${cota}`;
}
