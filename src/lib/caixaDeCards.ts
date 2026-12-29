// Caixa de entrada: cards sugeridos pela IA que esperam a sua aprovação. Fica neste aparelho.
export interface CardNaCaixa { id: string; frente: string; verso: string; assunto: string; origem: 'PDF' | 'Erro' }

export const EVENTO_CAIXA = 'rf-caixa-de-cards';
const chave = (userId: string) => `rf_caixa_cards:${userId}`;

export function lerCaixa(userId: string): CardNaCaixa[] {
  try {
    return JSON.parse(localStorage.getItem(chave(userId)) ?? '[]');
  } catch {
    return [];
  }
}

/** Lança erro se o armazenamento estiver cheio, para não fingir que guardou. */
export function gravarCaixa(userId: string, cards: CardNaCaixa[]) {
  localStorage.setItem(chave(userId), JSON.stringify(cards));
  window.dispatchEvent(new Event(EVENTO_CAIXA));
}

export function guardarNaCaixa(userId: string, novos: { frente: string; verso: string }[], assunto: string, origem: CardNaCaixa['origem']) {
  const atual = lerCaixa(userId);
  const frentes = new Set(atual.map((c) => c.frente));
  const entram = novos
    .filter((c) => !frentes.has(c.frente))
    .map((c) => ({ ...c, assunto, origem, id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}` }));
  gravarCaixa(userId, [...atual, ...entram]);
  return entram.length;
}

export interface ErroRegistrado {
  question?: string; correctAnswer?: string; yourAnswer?: string; comment?: string; comentario_geral?: string | null;
  alternativas?: Record<string, unknown>[] | null;
}

const limpo = (v: unknown) => String(v ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

export function textoDoErro(e: ErroRegistrado): string {
  const alternativas = (e.alternativas ?? [])
    .map((a) => limpo(`${a.letra ?? a.letter ?? ''} ${a.texto ?? a.text ?? ''}`))
    .filter(Boolean)
    .join(' | ');
  return [
    `[ERREI] Questão: ${limpo(e.question).slice(0, 300)}`,
    `Resposta certa: ${limpo(e.correctAnswer).slice(0, 100)}`,
    e.yourAnswer && `Marquei: ${limpo(e.yourAnswer).slice(0, 80)}`,
    alternativas && `Alternativas: ${alternativas.slice(0, 200)}`,
    (e.comment || e.comentario_geral) && `Comentário: ${limpo(e.comment || e.comentario_geral).slice(0, 150)}`,
  ].filter(Boolean).join('\n').slice(0, 790);
}
