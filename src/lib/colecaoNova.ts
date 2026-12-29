// Descobre qual coleção acabou de ser criada. Função pura: não altera nada.

/** Id da coleção com esse nome que não existia antes; null se ainda não chegou na lista. */
export function idDaColecaoNova(
  idsAntes: ReadonlySet<string>,
  nome: string,
  colecoes: readonly { id: string; name: string }[],
): string | null {
  const procurado = nome.trim();
  return colecoes.find((c) => !idsAntes.has(c.id) && c.name === procurado)?.id ?? null;
}
