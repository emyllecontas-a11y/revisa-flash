// Junta as repetidas do aparelho (sem IA) com as apontadas pela IA. Funções puras.
import { detectarDuplicatas, extrairTituloNota } from '@/lib/notas/zettelkasten';
import { ligacoesVisiveis, marcadasComoNaoRepetidas, type LinkSalvo } from './analise';

export interface Repetida {
  outraId: string;
  titulo: string;
  origem: 'identica' | 'parecida' | 'ia';
  justificativa: string;
  haDiferenca: boolean;
}

/** Negações e números: se mudam de um texto para o outro, não é só repetição. */
function sinais(texto: string): string {
  const palavras = texto.toLowerCase().match(/[\p{L}]+|\p{N}+(?:[.,]\p{N}+)*/gu) ?? [];
  return palavras.filter((p) => /^(não|nao|nunca|sem|jamais|nem)$|^\p{N}/u.test(p)).sort().join('|');
}

export const temDiferencaImportante = (a: string, b: string) => sinais(a) !== sinais(b);

/** `notas` deve trazer só fichas vivas da própria usuária. */
export function juntarRepetidas(
  nota: { id: string; texto: string },
  notas: { id: string; texto: string }[],
  links: LinkSalvo[],
  hashes: Map<string, string>,
): Repetida[] {
  const textos = new Map(notas.map((n) => [n.id, n.texto]));
  const ignoradas = marcadasComoNaoRepetidas(nota.id, links);
  const saida = new Map<string, Repetida>();
  const incluir = (outraId: string, origem: Repetida['origem'], justificativa = '') => {
    const texto = textos.get(outraId);
    if (texto === undefined || outraId === nota.id || ignoradas.has(outraId) || saida.has(outraId)) return;
    saida.set(outraId, {
      outraId,
      titulo: extrairTituloNota(texto, outraId),
      origem,
      justificativa,
      haDiferenca: origem !== 'identica' && temDiferencaImportante(nota.texto, texto),
    });
  };
  for (const d of detectarDuplicatas(nota, notas)) incluir(d.notaId, d.status === 'identica' ? 'identica' : 'parecida');
  for (const l of ligacoesVisiveis(nota.id, links, hashes)) {
    if (l.tipo === 'possivel_duplicata') incluir(l.outraId, 'ia', l.justificativa);
  }
  return [...saida.values()];
}
