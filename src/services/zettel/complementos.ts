// "O que falta nesta anotação?". Só pergunta à IA: este arquivo não grava nada.
import { pedirComplementos, type ErroConectar } from '@/services/ia/sugestao';
import type { StudyNote } from '@/services/notas/tipos';
import { ehFicha } from './analisar';

export const MAX_RELACIONADAS = 5;
const MAX_TEXTO = 600;

/** Até 5 fichas já ligadas a esta, na ordem recebida. Nunca o banco inteiro. */
export function escolherRelacionadas(nota: StudyNote, notas: StudyNote[], ids: string[]): StudyNote[] {
  const porId = new Map(
    notas.filter((n) => n.user_id === nota.user_id && n.id !== nota.id && ehFicha(n)).map((n) => [n.id, n]),
  );
  return [...new Set(ids)].flatMap((id) => porId.get(id) ?? []).slice(0, MAX_RELACIONADAS);
}

export type ResultadoComplementos =
  | { tipo: 'ok'; itens: string[] }
  | { tipo: 'curta' }
  | { tipo: 'erro'; codigo: ErroConectar };

export async function buscarComplementos(
  nota: StudyNote,
  relacionadas: StudyNote[],
  aceitos: () => string[],
  pedir: typeof pedirComplementos = pedirComplementos,
): Promise<ResultadoComplementos> {
  if (!aceitos().length) return { tipo: 'erro', codigo: 'consentimento' };
  const texto = nota.texto.slice(0, MAX_TEXTO);
  if (!ehFicha(nota) || texto.trim().split(/\s+/).length < 3) return { tipo: 'curta' };
  const r = await pedir(texto, relacionadas.slice(0, MAX_RELACIONADAS).map((n) => n.texto.slice(0, MAX_TEXTO)), aceitos());
  if (r.tipo === 'erro') return r;
  // Desligou no meio do caminho: não mostra
  if (!aceitos().length) return { tipo: 'erro', codigo: 'consentimento' };
  return { tipo: 'ok', itens: r.dados.slice(0, 3) };
}
