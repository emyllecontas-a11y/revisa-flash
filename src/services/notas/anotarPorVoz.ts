// "Anotar que ...": grava primeiro; assunto e pontuação vêm depois e nunca impedem o salvamento.
import { marcadorFalado } from '@/lib/notas/marcadores';
import type { Assunto, ContextoResolvido } from '@/lib/notas/reconhecerAssuntos';
import { reconhecer } from '@/lib/notas/reconhecerAssuntos';
import { formatarDitado } from '@/lib/ditadoVoz';
import { pontuarTexto } from '@/lib/pontuarTexto';
import { localDateStr } from '@/utils/date';
import { observarDicionario } from './dicionarioDeAssuntos';
import { alterarNota, alterarVinculos, criarNota, lerNota, proximaOrdem } from './notasRepositorio';

export type OrigemAnotacao = 'voz' | 'digitado';

/** Voz: comandos de pontuação e maiúscula inicial. Digitado: fica como foi escrito. */
export function prepararTexto(bruto: string, origem: OrigemAnotacao): string {
  if (origem === 'digitado') return bruto.trim();
  const texto = formatarDitado(bruto).trim();
  return texto.charAt(0).toLocaleUpperCase('pt-BR') + texto.slice(1);
}

function carregarDicionario(userId: string, limiteMs = 3000): Promise<Assunto[]> {
  return new Promise((resolver) => {
    let parar: (() => void) | undefined;
    let pronto = false;
    const terminar = (d: Assunto[]) => {
      if (pronto) return;
      pronto = true;
      clearTimeout(prazo);
      parar?.();
      resolver(d);
    };
    const prazo = setTimeout(() => terminar([]), limiteMs);
    observarDicionario(userId, terminar)
      .then((fn) => (pronto ? fn() : (parar = fn)))
      .catch(() => terminar([]));
  });
}

export async function salvarAnotacao(
  userId: string,
  bruto: string,
  origem: OrigemAnotacao,
  capturarContexto: (dicionario: Assunto[]) => Promise<ContextoResolvido | null>,
  marcadores: string[] = [],
) {
  const texto = prepararTexto(bruto, origem);
  if (!texto) throw new Error('Anotação vazia');
  const dia = localDateStr();
  const falado = marcadorFalado(texto);
  const id = await criarNota(userId, dia, await proximaOrdem(userId, dia), [], {
    texto,
    origem,
    texto_ditado: origem === 'voz' ? bruto : null,
    marcadores: falado ? [...marcadores, falado] : marcadores,
  });
  try {
    const dicionario = await carregarDicionario(userId);
    const contexto = await capturarContexto(dicionario);
    await alterarVinculos(userId, id, (n) => ({ vinculos: reconhecer(n.texto, dicionario, contexto, n.vinculos_rejeitados) }));
  } catch {
    // a anotação já está salva, só fica sem assunto
  }
  return { id, dia, texto, origem };
}

/** Continua a mesma anotação. Devolve falso se ela foi apagada. */
export async function acrescentarNaAnotacao(
  userId: string,
  id: string,
  bruto: string,
  capturarContexto: (dicionario: Assunto[]) => Promise<ContextoResolvido | null>,
): Promise<boolean> {
  if (!(await lerNota(userId, id))) return false;
  const trecho = formatarDitado(bruto).trim();
  if (!trecho) return true;
  // Lê o texto gravado agora: uma correção feita à mão não se perde
  await alterarNota(userId, id, (n) => ({
    texto: /^[,.;:!?]/.test(trecho) || !n.texto ? n.texto + trecho : `${n.texto} ${trecho}`,
    texto_ditado: n.texto_ditado ? `${n.texto_ditado} ${bruto}` : bruto,
  }));
  try {
    const dicionario = await carregarDicionario(userId);
    const contexto = await capturarContexto(dicionario);
    await alterarVinculos(userId, id, (n) => ({ vinculos: reconhecer(n.texto, dicionario, contexto, n.vinculos_rejeitados) }));
  } catch {
    // o texto já está salvo
  }
  return true;
}

export type ResultadoDaPontuacao = 'pontuada' | 'como-falada' | 'nenhum';

/** Só troca o texto se ninguém mexeu nele desde que foi salvo. */
export async function pontuarAnotacao(
  userId: string,
  id: string,
  textoSalvo: string,
  podeAplicar: () => boolean = () => true,
): Promise<ResultadoDaPontuacao> {
  try {
    const r = await pontuarTexto(textoSalvo);
    if (r.tipo !== 'ok') return 'como-falada';
    if (r.texto === textoSalvo) return 'nenhum';
    const nota = await lerNota(userId, id);
    if (!nota || nota.texto !== textoSalvo || !podeAplicar()) return 'nenhum';
    await alterarNota(userId, id, (atual) => (atual.texto === textoSalvo ? { texto: r.texto } : {}));
    return 'pontuada';
  } catch {
    return 'como-falada';
  }
}
