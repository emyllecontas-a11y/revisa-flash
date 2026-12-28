export const studyNoteAnaliseSchema = {
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string', maxLength: 64 },
    user_id: { type: 'string' },
    nota_id: { type: 'string' },
    hash_texto: { type: 'string' },
    conceitos: { type: 'array', items: { type: 'object', additionalProperties: true } },
    versao: { type: 'number' },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    server_updated_at: { type: ['string', 'null'] },
    is_deleted: { type: 'boolean' },
  },
  required: ['id', 'user_id', 'nota_id', 'hash_texto'],
};

export const studyNoteLinkSchema = {
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string', maxLength: 64 },
    user_id: { type: 'string' },
    nota_a: { type: 'string' },
    nota_b: { type: 'string' },
    conceito: { type: 'string' },
    tipo: { type: 'string' },
    registro: { type: 'string' }, // 'sugestao' | 'decisao'
    estado: { type: 'string' }, // 'sugerida' | 'aceita' | 'recusada'
    confianca: { type: 'number' },
    justificativa: { type: ['string', 'null'] },
    hash_a: { type: ['string', 'null'] },
    hash_b: { type: ['string', 'null'] },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    server_updated_at: { type: ['string', 'null'] },
    is_deleted: { type: 'boolean' },
  },
  required: ['id', 'user_id', 'nota_a', 'tipo', 'registro', 'estado'],
};
