// Junta as repetidas do aparelho (sem IA) com as apontadas pela IA. Funções puras.
import { extrairTituloNota } from '@/lib/notas/zettelkasten';
import { ligacoesVisiveis, marcadasComoNaoRepetidas, type LinkSalvo } from './analise';

export interface Repetida {
  outraId: string;
  titulo: string;
  origem: 'identica' | 'parecida' | 'ia';
  justificativa: string;
  haDiferenca: boolean;
}

const MINIMO_DE_PALAVRAS = 6;
const LIMITE_PARECIDA = 0.8;

/** Sem acento, caixa ou pontuação. Letras gregas e símbolos (↑ ↓ + <) continuam contando. */
function palavrasDe(texto: string): string[] {
  const limpo = texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return limpo.split(/[^\p{L}\p{N}\p{S}]+/u).filter(Boolean);
}

/** Grupos de 3 palavras seguidas. */
function trincas(palavras: string[]): Set<string> {
  const saida = new Set<string>();
  for (let i = 0; i + 3 <= palavras.length; i++) saida.add(palavras.slice(i, i + 3).join(' '));
  return saida;
}

/** Repetidas achadas no aparelho: texto igual ou 0,8 ou mais de trincas em comum (Jaccard). */
function repetidasLocais(nota: { id: string; texto: string }, notas: { id: string; texto: string }[]) {
  const palavras = palavrasDe(nota.texto);
  if (!palavras.length) return [];
  const texto = palavras.join(' ');
  const minhas = trincas(palavras);
  const achadas: { id: string; origem: 'identica' | 'parecida'; semelhanca: number }[] = [];

  for (const outra of notas) {
    if (outra.id === nota.id) continue;
    const dela = palavrasDe(outra.texto);
    if (dela.join(' ') === texto) {
      achadas.push({ id: outra.id, origem: 'identica', semelhanca: 1 });
      continue;
    }
    // Texto curto: só vale se for idêntico
    if (palavras.length < MINIMO_DE_PALAVRAS || dela.length < MINIMO_DE_PALAVRAS) continue;
    const trincasDela = trincas(dela);
    let comuns = 0;
    for (const t of trincasDela) if (minhas.has(t)) comuns++;
    const semelhanca = comuns / (minhas.size + trincasDela.size - comuns);
    if (semelhanca >= LIMITE_PARECIDA) achadas.push({ id: outra.id, origem: 'parecida', semelhanca });
  }

  return achadas.sort((a, b) => b.semelhanca - a.semelhanca);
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
  for (const r of repetidasLocais(nota, notas)) incluir(r.id, r.origem);
  for (const l of ligacoesVisiveis(nota.id, links, hashes)) {
    if (l.tipo === 'possivel_duplicata') incluir(l.outraId, 'ia', l.justificativa);
  }
  return [...saida.values()];
}
