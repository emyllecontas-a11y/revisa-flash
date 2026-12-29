// Resumo para revisão: o que é pedido à IA e como as anotações vão marcadas. Funções puras.
import type { StudyNote } from '@/services/notas/tipos';
import { selecionarAnotacoes } from './contextoDaPergunta';

export const PEDIDO_DE_RESUMO = `Faça um resumo para eu revisar este assunto. Seja breve e use estes títulos, pulando o que não houver:
O QUE ESTUDEI
PONTOS IMPORTANTES
ONDE ERREI
DÚVIDAS EM ABERTO
PERGUNTAS PARA ME TESTAR (até 5, sem as respostas)
As marcas [IMPORTANTE], [ERREI] e [DÚVIDA] no começo das anotações são minhas. Antes da linha ===GERAL===, use somente as anotações e apenas liste as dúvidas. Se houver dúvida em aberto, depois de ===GERAL=== tente responder cada uma, repetindo a dúvida antes da resposta. Se não tiver certeza, diga que não sabe.`;

function marcas(n: StudyNote): string {
  const saida: string[] = [];
  if (n.marcadores.includes('importante')) saida.push('[IMPORTANTE]');
  if (n.marcadores.includes('errei')) saida.push('[ERREI]');
  if (n.marcadores.includes('duvida') && !n.duvida_resolvida_em) saida.push('[DÚVIDA]');
  return saida.length ? `${saida.join(' ')} ` : '';
}

/** Cópias marcadas, já dentro dos limites de envio. As anotações não são alteradas. */
export const anotacoesParaResumo = (notas: StudyNote[]) =>
  selecionarAnotacoes(notas.filter((n) => n.texto.trim()).map((n) => ({ ...n, texto: marcas(n) + n.texto.trim() })));
