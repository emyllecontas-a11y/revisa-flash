// Limite de revisões por dia: o atraso é distribuído sem mudar nenhuma data.
const CHAVE = 'rf_limite_revisoes';

export function lerLimite(): number {
  try {
    const v = localStorage.getItem(CHAVE);
    return v === null ? 5 : Number(v) || 0;
  } catch {
    return 5;
  }
}
export function salvarLimite(n: number) {
  try {
    localStorage.setItem(CHAVE, String(n));
  } catch {
    // mantém só na tela
  }
}

/** Quantas atrasadas cabem hoje. limite 0 = sem limite. */
export function cotaAtrasadas(limite: number, deHoje: number, feitasHoje: number, atrasadas: number): number {
  if (limite <= 0) return atrasadas;
  return Math.min(atrasadas, Math.max(0, limite - deHoje - feitasHoje));
}
