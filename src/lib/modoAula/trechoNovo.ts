/** O reconhecedor entrega sempre o texto inteiro; devolve só o que ainda não foi salvo. */
export function trechoNovo(total: string, jaSalvo: string): string {
  return total.startsWith(jaSalvo) ? total.slice(jaSalvo.length).trim() : total.trim();
}

/** Marca que liga a anotação à aula (usa o campo "marcadores", sem mudar o banco). */
export const marcaDaAula = (aulaId: string) => `aula:${aulaId}`;
