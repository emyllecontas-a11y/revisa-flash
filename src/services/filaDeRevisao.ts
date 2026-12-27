// Fila da tela /revisar: a mesma regra e a mesma cota do Calendário.
import { cotaAtrasadas } from '@/utils/limiteRevisoes';
import { localDateStr } from '@/utils/date';
import { separarRevisoes } from './resumoDoDiaService';
import type { RevisaoAConcluir } from './concluirRevisao';

export interface ItemDaFila extends RevisaoAConcluir {
  nextReviewDate: string;
  completedAt?: string | null;
  discipline?: string;
  atrasada: boolean;
}
export type RevisaoGravada = Omit<ItemDaFila, 'atrasada'>;

const chave = (r: RevisaoGravada) => `${r.kind}:${r.assuntoId}`;

/** Atrasadas até a cota (ou todas), depois as de hoje. */
export function montarFila(
  revisoes: RevisaoGravada[],
  opcoes: { incluirTodas: boolean; limite: number; concluidasHoje: number },
  agora = new Date(),
): ItemDaFila[] {
  const { atrasadas, deHoje } = separarRevisoes(revisoes, chave, agora);
  const cota = opcoes.incluirTodas
    ? atrasadas.length
    : cotaAtrasadas(opcoes.limite, deHoje.length, opcoes.concluidasHoje, atrasadas.length);
  return [
    ...atrasadas.slice(0, cota).map((r) => ({ ...r, atrasada: true })),
    ...deHoje.map((r) => ({ ...r, atrasada: false })),
  ];
}

/** Falso quando já foi concluída, excluída ou empurrada para o futuro. */
export function aindaVence(item: ItemDaFila, atuais: RevisaoGravada[], agora = new Date()) {
  const atual = atuais.find((r) => r.id === item.id);
  return !!atual && !atual.completedAt && localDateStr(new Date(atual.nextReviewDate)) <= localDateStr(agora);
}
