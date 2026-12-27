// src/lib/anotacoes-types.ts

import { CORES_NEON, OPACIDADE_PADRAO, corComOpacidade } from './coresGrifo';

export type QuestaoOrigem = 'lista' | 'simulado' | 'caderno';

/** Campo onde o grifo foi feito. Alternativas usam "alternativa_A", "alternativa_B"... */
export type CampoAlvo =
  | 'enunciado'
  | 'comentario'
  | `alternativa_${'A' | 'B' | 'C' | 'D' | 'E'}`;

export type CorGrifo = 'yellow' | 'green' | 'pink' | 'blue' | 'red';

export interface RectGrifo {
  x1: number; // 0..1 relativo ao bloco
  y1: number;
  x2: number;
  y2: number;
  /** Só no 1º retângulo: posição do trecho no texto, para achar a repetição certa. */
  i?: number;
}

export interface AnotacaoQuestao {
  id: string;
  user_id: string;
  questao_origem: QuestaoOrigem;
  questao_id: string;
  campo_alvo: CampoAlvo;
  texto_snippet: string | null;
  cor: CorGrifo;
  rects: RectGrifo[];
  created_at: string;
  updated_at: string;
  isdeleted: boolean;
}

// Cores neon (paleta única do app, em src/lib/coresGrifo.ts).
// "bg" usa a opacidade padrão; quem desenha o grifo de verdade usa a opacidade escolhida
// pela usuária (useOpacidadeGrifo + corComOpacidade).
const montarCor = (k: CorGrifo) => ({
  ...CORES_NEON[k],
  bg: corComOpacidade(CORES_NEON[k].dot, OPACIDADE_PADRAO),
});

export const CORES_GRIFO: Record<CorGrifo, { label: string; dot: string; bg: string }> = {
  yellow: montarCor('yellow'),
  green: montarCor('green'),
  pink: montarCor('pink'),
  blue: montarCor('blue'),
  red: montarCor('red'),
};