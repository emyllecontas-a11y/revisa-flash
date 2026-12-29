// Coleções do "Meu Segundo Cérebro". Nomes iguais no Supabase; só pendente e rev_local são locais.
const texto = { type: 'string' };
const opcional = { type: ['string', 'null'] };

const comuns = {
  id: { type: 'string', maxLength: 64 },
  user_id: texto,
  created_at: texto,
  updated_at: texto,
  server_updated_at: opcional,
  is_deleted: { type: 'boolean' },
  pendente: { type: 'boolean' },
  rev_local: { type: 'number' },
};

export const studyNoteSchema = {
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    ...comuns,
    dia: texto,
    ordem: { type: 'number' },
    texto,
    texto_ditado: opcional,
    origem: texto,
    marcadores: { type: 'array', items: texto },
    duvida_resolvida_em: opcional,
    tarefa_prazo: opcional,
    tarefa_feita_em: opcional,
    erro_id: opcional,
    vinculos: {
      type: 'array',
      items: {
        type: 'object',
        properties: { tipo: texto, alvo_id: texto, origem: texto, sugestao: { type: 'boolean' } },
      },
    },
    vinculos_rejeitados: { type: 'array', items: texto },
    conflito_de: opcional,
  },
  required: ['id', 'user_id', 'dia', 'texto'],
} as const;

export const studyNoteAliasSchema = {
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: { ...comuns, tipo: texto, alvo_id: texto, apelido: texto },
  required: ['id', 'user_id'],
} as const;

/** Ligação da anotação com card, erro ou questão. */
export const studyNoteRefSchema = {
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string', maxLength: 64 },
    user_id: { type: 'string' },
    nota_id: { type: 'string' },
    ref_tipo: { type: 'string' },
    ref_id: { type: 'string' },
    registro: { type: 'string' },
    estado: { type: 'string' },
    origem: { type: 'string' },
    hash_nota: { type: ['string', 'null'] },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    server_updated_at: { type: ['string', 'null'] },
    is_deleted: { type: 'boolean' },
  },
  required: ['id', 'user_id', 'nota_id', 'ref_tipo', 'ref_id', 'registro', 'estado'],
};
