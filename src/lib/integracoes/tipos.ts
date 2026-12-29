// Ligação de uma anotação com um card, erro ou questão (tabela study_note_refs).
import { sha256 } from '@/lib/zettel/analise';

export type RefTipo = 'card' | 'erro' | 'questao';

export interface AlvoDaRef {
  tipo: RefTipo;
  id: string;
}

export interface RefSalva {
  id: string;
  user_id: string;
  nota_id: string;
  ref_tipo: RefTipo;
  ref_id: string;
  registro: 'sugestao' | 'decisao';
  estado: 'sugerida' | 'aceita' | 'recusada';
  origem: 'manual' | 'local' | 'ia';
  hash_nota: string | null;
  created_at: string;
  updated_at: string;
  server_updated_at?: string | null;
  is_deleted: boolean;
}

/** Mesmo par em dois aparelhos gera o mesmo id, então não duplica. */
export const idRef = (userId: string, notaId: string, alvo: AlvoDaRef, registro: RefSalva['registro']) =>
  sha256([userId, notaId, alvo.tipo, alvo.id, registro].join('|'));
