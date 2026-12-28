// Escolhe no aparelho as fichas que vale a pena a IA comparar. Funções puras.
import { gerarChaveConceito } from './conceitos';

export interface FichaIndexavel {
  id: string;
  texto: string;
  /** Chaves de conceitos, sinônimos e conceitos amplos. */
  chaves: string[];
  /** Ids de tópicos e subtópicos confirmados. */
  assuntos: string[];
}

export const MAX_CANDIDATAS = 8;

/** Palavras com pelo menos 5 letras, sem repetição. */
export function palavrasFortes(texto: string): Set<string> {
  return new Set(gerarChaveConceito(texto).split(' ').filter((p) => p.length >= 5));
}

type Indice = Map<string, string[]>;

function indexar(indice: Indice, chave: string, id: string) {
  const ids = indice.get(chave);
  if (ids) ids.push(id);
  else indice.set(chave, [id]);
}

export function escolherCandidatas(alvo: FichaIndexavel, fichas: FichaIndexavel[], max = MAX_CANDIDATAS): string[] {
  const porConceito: Indice = new Map();
  const porAssunto: Indice = new Map();
  const porPalavra: Indice = new Map();
  for (const f of fichas) {
    if (f.id === alvo.id) continue;
    for (const c of new Set(f.chaves)) indexar(porConceito, c, f.id);
    for (const a of new Set(f.assuntos)) indexar(porAssunto, a, f.id);
    for (const p of palavrasFortes(f.texto)) indexar(porPalavra, p, f.id);
  }

  const pontos = new Map<string, number>();
  const somar = (ids: string[] | undefined, valor: number) =>
    ids?.forEach((id) => pontos.set(id, (pontos.get(id) ?? 0) + valor));
  for (const c of new Set(alvo.chaves)) somar(porConceito.get(c), 100);
  for (const a of new Set(alvo.assuntos)) somar(porAssunto.get(a), 50);

  // Semelhança de palavras sozinha só conta com pelo menos duas em comum
  const comuns = new Map<string, number>();
  for (const p of palavrasFortes(alvo.texto)) porPalavra.get(p)?.forEach((id) => comuns.set(id, (comuns.get(id) ?? 0) + 1));
  for (const [id, n] of comuns) {
    if (n >= 2 || pontos.has(id)) pontos.set(id, (pontos.get(id) ?? 0) + Math.min(n, 40));
  }

  return [...pontos]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([id]) => id);
}
