// Card parecido: frente igual depois de normalizar, ou 0,8 ou mais de trincas de letras em comum.

const normalizar = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/<[^>]*>/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const trincas = (texto: string) => {
  const saida = new Set<string>();
  for (let i = 0; i + 3 <= texto.length; i++) saida.add(texto.slice(i, i + 3));
  return saida;
};

export function semelhanca(a: string, b: string): number {
  const x = normalizar(a);
  const y = normalizar(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const tx = trincas(x);
  const ty = trincas(y);
  let comuns = 0;
  for (const t of tx) if (ty.has(t)) comuns++;
  const total = tx.size + ty.size - comuns;
  return total ? comuns / total : 0;
}

export const LIMITE_PARECIDO = 0.8;

export function cardParecido<T extends { front: string }>(frente: string, cards: T[]): T | null {
  return cards.find((c) => semelhanca(frente, c.front) >= LIMITE_PARECIDO) ?? null;
}
