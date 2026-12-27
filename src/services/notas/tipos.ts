export interface Sincronizavel {
  id: string;
  user_id: string;
  created_at: string;
  updated_at: string;
  server_updated_at: string | null;
  is_deleted: boolean;
  pendente: boolean;
  rev_local: number;
  [campo: string]: any;
}

export interface Vinculo {
  tipo: 'disciplina' | 'topico' | 'subtopico';
  alvo_id: string;
  origem: 'texto' | 'contexto' | 'manual';
  sugestao: boolean;
}

export interface StudyNote extends Sincronizavel {
  dia: string;
  ordem: number;
  texto: string;
  texto_ditado: string | null;
  origem: 'digitado' | 'voz';
  marcadores: string[];
  duvida_resolvida_em: string | null;
  tarefa_prazo: string | null;
  tarefa_feita_em: string | null;
  erro_id: string | null;
  vinculos: Vinculo[];
  vinculos_rejeitados: string[];
  conflito_de: string | null;
}
