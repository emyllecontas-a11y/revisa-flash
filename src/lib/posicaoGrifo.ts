// src/lib/posicaoGrifo.ts
// Quando a palavra grifada aparece mais de uma vez no texto, decide qual delas é a do grifo.

/** Todas as posições em que `trecho` aparece em `texto`. */
export function ocorrencias(texto: string, trecho: string): number[] {
  const posicoes: number[] = [];
  if (!trecho) return posicoes;
  for (let i = texto.indexOf(trecho); i >= 0; i = texto.indexOf(trecho, i + 1)) posicoes.push(i);
  return posicoes;
}

/** O item com a menor distância. */
export function maisProximo<T>(itens: T[], distancia: (item: T) => number): T | undefined {
  let melhor: T | undefined;
  let menor = Infinity;
  for (const item of itens) {
    const d = distancia(item);
    if (d < menor) { menor = d; melhor = item; }
  }
  return melhor;
}
