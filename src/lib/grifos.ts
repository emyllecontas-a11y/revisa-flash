// Significado de cada cor de grifo e como os grifos viram material para o caderno e os cards.
import type { StudyNote } from '@/services/notas/tipos';

export const SENTIDO_DO_GRIFO = {
  yellow: { cor: 'Amarelo', sentido: 'Importante', marca: '', marcadores: ['importante'] },
  green: { cor: 'Verde', sentido: 'Definição ou conceito', marca: '[DEFINIÇÃO] ', marcadores: [] },
  blue: { cor: 'Azul', sentido: 'Exemplo ou detalhe', marca: '[EXEMPLO] ', marcadores: [] },
  pink: { cor: 'Rosa', sentido: 'Dúvida', marca: '', marcadores: ['duvida'] },
  red: { cor: 'Vermelho', sentido: 'Cai na prova', marca: '[CAI NA PROVA] ', marcadores: [] },
} as const;

export interface Grifo {
  id: string;
  file_id: string;
  page_number: number;
  text_snippet?: string;
  color?: string;
  created_at?: string;
  updated_at?: string;
  isDeleted?: boolean;
}

/** Cada grifo vira uma "anotação" só na memória: nada é gravado nas suas anotações. */
export function grifosComoNotas(grifos: Grifo[], nomes: Map<string, string>): StudyNote[] {
  return grifos.flatMap((g) => {
    const texto = (g.text_snippet ?? '').replace(/\s+/g, ' ').trim();
    const s = SENTIDO_DO_GRIFO[(g.color ?? 'yellow') as keyof typeof SENTIDO_DO_GRIFO];
    if (g.isDeleted || !texto || !s || !nomes.has(g.file_id)) return [];
    return [{
      id: `grifo:${g.id}`,
      dia: (g.created_at ?? '').slice(0, 10),
      ordem: g.page_number,
      texto: `${s.marca}${texto} (fonte: ${nomes.get(g.file_id)}, p. ${g.page_number})`,
      marcadores: [...s.marcadores],
      duvida_resolvida_em: null,
      is_deleted: false,
      updated_at: g.updated_at ?? '',
    } as unknown as StudyNote];
  });
}

export function lerCards(resposta: string): { frente: string; verso: string }[] {
  try {
    const { cards } = JSON.parse(resposta.slice(resposta.indexOf('{'), resposta.lastIndexOf('}') + 1));
    return (cards as { frente?: unknown; verso?: unknown }[]).flatMap((c) =>
      typeof c.frente === 'string' && typeof c.verso === 'string' && c.frente.trim() && c.verso.trim()
        ? [{ frente: c.frente.trim(), verso: c.verso.trim() }]
        : [],
    );
  } catch {
    return [];
  }
}
