// src/utils/nomeCurto.ts
//
// Nome mais curto para MOSTRAR na tela do filtro. Só muda o que a pessoa vê:
// o nome guardado no banco, as chaves do filtro e a pesquisa continuam iguais.
//
// Regra: tira os parênteses que são só uma lista de exemplos (com vírgula ou "etc"),
// e também um parêntese que ficou aberto por causa de nome cortado com "...".
// Parênteses curtos e úteis, como "(Português)", "(RUE)" ou "(arts. 15 a 19)", ficam.
export function nomeCurto(nome: string): string {
  const original = nome.trim();
  const curto = original
    .replace(/\s*\([^()]*(?:,|\betc\b)[^()]*\)/gi, "") // (Ponto, Vírgula, etc)
    .replace(/\s*\([^()]*$/, "") // "(Pleonasmo, Ambiguidade, ..." sem fechar
    .replace(/\s+([.,;:])/g, "$1") // "Fonética . Separação" -> "Fonética. Separação"
    .replace(/\s{2,}/g, " ")
    .trim();
  return curto || original;
}
