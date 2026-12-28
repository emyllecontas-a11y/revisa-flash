export type TipoRelacao =
  | 'mesmo_conceito'
  | 'complementa'
  | 'exemplo_de'
  | 'parte_de'
  | 'causa_de'
  | 'contraste'
  | 'possivel_contradicao'
  | 'possivel_duplicata';

export type RegistroLink = 'sugestao' | 'decisao';
export type EstadoLink = 'sugerida' | 'aceita' | 'recusada';

export interface ConceitoNota {
  chave: string;
  nomeOriginal: string;
  sinonimos: string[];
  amplos: string[];
}

export interface RelacaoNota {
  origemNotaId: string;
  destinoNotaId: string;
  conceito: string;
  tipo: TipoRelacao;
  confianca: number;
  justificativa: string;
}
