// Regras do "Perguntar à IA": quais anotações vão e como ler a resposta. Funções puras.
import type { StudyNote } from '@/services/notas/tipos';

export const MAXIMO_DE_ANOTACOES = 30;
export const MAXIMO_DE_CARACTERES = 8000;
export const MAXIMO_POR_ANOTACAO = 1500;
export const MAXIMO_DA_PERGUNTA = 1000;
export const MARCA_GERAL = '===GERAL===';

export interface AnotacaoSelecionada {
  id: string;
  numero: number;
  /** AAAA-MM-DD */
  dia: string;
  texto: string;
}

const prioridade = (n: StudyNote) =>
  n.marcadores.includes('importante') ? 0
  : n.marcadores.includes('errei') ? 1
  : n.marcadores.includes('duvida') && !n.duvida_resolvida_em ? 2
  : 3;

/** Importantes, erros, dúvidas abertas e depois as demais (mais novas primeiro), até o limite. */
export function selecionarAnotacoes(notas: StudyNote[]) {
  const validas = notas
    .filter((n) => !n.is_deleted && n.texto.trim())
    .sort((a, b) => prioridade(a) - prioridade(b) || b.dia.localeCompare(a.dia) || a.ordem - b.ordem);
  const escolhidas: AnotacaoSelecionada[] = [];
  let total = 0;
  for (const n of validas) {
    if (escolhidas.length >= MAXIMO_DE_ANOTACOES) break;
    const texto = n.texto.trim().slice(0, MAXIMO_POR_ANOTACAO);
    if (total + texto.length > MAXIMO_DE_CARACTERES) continue;
    total += texto.length;
    escolhidas.push({ id: n.id, numero: escolhidas.length + 1, dia: n.dia, texto });
  }
  return { escolhidas, foraDoLimite: validas.length - escolhidas.length };
}

/** Separa o que veio das anotações do conhecimento geral e acha os números citados: [1], [2, 3]. */
export function separarResposta(bruto: string, quantas: number) {
  const [antes = '', ...depois] = bruto.split(MARCA_GERAL);
  const texto = antes.trim();
  const geral = depois.join('\n').trim();
  const citados = new Set<number>();
  for (const grupo of texto.matchAll(/\[([\d\s,;]+)\]/g)) {
    for (const parte of grupo[1].split(/[\s,;]+/)) {
      const n = Number(parte);
      if (n >= 1 && n <= quantas) citados.add(n);
    }
  }
  return { texto, conhecimentoGeral: geral || undefined, citados: [...citados].sort((a, b) => a - b) };
}
