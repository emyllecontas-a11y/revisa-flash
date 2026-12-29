// Regras do caderno de revisão. Funções puras: nenhuma anotação é alterada.
import type { StudyNote } from '@/services/notas/tipos';

export const MAXIMO_DE_LOTES = 5;
const POR_LOTE = 30;
const CARACTERES_POR_LOTE = 8000;
const CARACTERES_POR_PEDACO = 1400;

export interface Pedaco {
  id: string;
  numero: number;
  dia: string;
  texto: string;
}

function marcas(n: StudyNote): string {
  const saida: string[] = [];
  if (n.marcadores.includes('importante')) saida.push('[IMPORTANTE]');
  if (n.marcadores.includes('errei')) saida.push('[ERREI]');
  if (n.marcadores.includes('duvida') && !n.duvida_resolvida_em) saida.push('[DÚVIDA]');
  return saida.length ? `${saida.join(' ')} ` : '';
}

const validas = (notas: StudyNote[]) =>
  notas
    .filter((n) => !n.is_deleted && n.texto.trim())
    .sort((a, b) => a.dia.localeCompare(b.dia) || a.ordem - b.ordem || a.id.localeCompare(b.id));

/** Anotação longa é dividida em pedaços, para nada ser cortado. */
function partir(texto: string): string[] {
  const partes: string[] = [];
  let resto = texto;
  while (resto.length > CARACTERES_POR_PEDACO) {
    const espaco = resto.lastIndexOf(' ', CARACTERES_POR_PEDACO);
    const corte = espaco > CARACTERES_POR_PEDACO / 2 ? espaco : CARACTERES_POR_PEDACO;
    partes.push(resto.slice(0, corte).trim());
    resto = resto.slice(corte).trim();
  }
  if (resto) partes.push(resto);
  return partes;
}

export function montarLotes(notas: StudyNote[]) {
  const lotes: Pedaco[][] = [];
  let atual: Pedaco[] = [];
  let total = 0;
  let fora = 0;
  for (const n of validas(notas)) {
    for (const parte of partir(n.texto.trim())) {
      const texto = marcas(n) + parte;
      if (atual.length >= POR_LOTE || total + texto.length > CARACTERES_POR_LOTE) {
        lotes.push(atual);
        atual = [];
        total = 0;
      }
      atual.push({ id: n.id, numero: atual.length + 1, dia: n.dia, texto });
      total += texto.length;
    }
  }
  if (atual.length) lotes.push(atual);
  for (const lote of lotes.slice(MAXIMO_DE_LOTES)) fora += lote.length;
  return { lotes: lotes.slice(0, MAXIMO_DE_LOTES), fora };
}

/** Muda quando há anotação nova, apagada, editada ou remarcada. */
export function assinaturaDasNotas(notas: StudyNote[]): string {
  const base = validas(notas).map((n) => `${n.id}|${marcas(n)}|${n.texto.trim()}`).sort().join('\n');
  let h = 5381;
  for (let i = 0; i < base.length; i++) h = ((h * 33) ^ base.charCodeAt(i)) >>> 0;
  return `${base.length}-${h.toString(36)}`;
}

/** Junta as partes de vários envios: blocos com o mesmo título viram um só. */
export function juntarCadernos(partes: string[]): string {
  const blocos = new Map<string, { titulo: string; linhas: string[] }>();
  for (const parte of partes) {
    let chave = '';
    for (const linha of parte.replace(/```[a-z]*\n?/g, '').split('\n')) {
      const titulo = /^##\s+(.+)$/.exec(linha.trim())?.[1]?.trim();
      if (titulo) {
        chave = titulo.toLocaleLowerCase('pt-BR');
        if (!blocos.has(chave)) blocos.set(chave, { titulo, linhas: [] });
        continue;
      }
      if (!linha.trim()) continue;
      if (!blocos.has(chave)) blocos.set(chave, { titulo: '', linhas: [] });
      blocos.get(chave)!.linhas.push(linha);
    }
  }
  // Erros e dúvidas ficam no fim
  const peso = (t: string) => (/dúvida/i.test(t) ? 2 : /atenção/i.test(t) ? 1 : 0);
  return [...blocos.values()]
    .filter((b) => b.linhas.length)
    .sort((a, b) => peso(a.titulo) - peso(b.titulo))
    .map((b) => (b.titulo ? `## ${b.titulo}\n\n` : '') + b.linhas.join('\n'))
    .join('\n\n');
}

const numeros = (texto: string) => texto.match(/\d+(?:[.,]\d+)*/g) ?? [];

/** Números que aparecem no caderno e não estão em nenhuma anotação: conferir. */
export function numerosNaoAnotados(caderno: string, notas: StudyNote[]): string[] {
  const anotados = new Set(validas(notas).flatMap((n) => numeros(n.texto)));
  const semNumeracao = caderno.replace(/^(\s*(?:#+\s*)?)\d+[.)]\s+/gm, '$1');
  return [...new Set(numeros(semNumeracao).filter((n) => !anotados.has(n)))];
}

const marcaDaNota = (n: StudyNote) => assinaturaDasNotas([n]);

/** Anotações que ainda não entraram no caderno, ou que mudaram depois. */
export const notasNovas = (notas: StudyNote[], incluidas: Record<string, string>) =>
  validas(notas).filter((n) => incluidas[n.id] !== marcaDaNota(n));

export const marcarIncluidas = (notas: StudyNote[]): Record<string, string> =>
  Object.fromEntries(validas(notas).map((n) => [n.id, marcaDaNota(n)]));
