// Adapta análises e ligações ao motor das anotações sem mudar o banco do aparelho.
// Essas coleções não têm "pendente" nem "rev_local": sem server_updated_at = ainda não enviada.
import type { Local } from './motorDeSync';
import type { Sincronizavel } from './tipos';

export const TABELAS_ZETTEL = ['study_note_analises', 'study_note_links', 'study_note_refs'] as const;

/** updated_at faz o papel de revisão: se mudar durante o envio, a linha continua pendente. */
const paraMotor = (d: any): Sincronizavel => ({
  ...d,
  server_updated_at: d.server_updated_at ?? null,
  pendente: !d.server_updated_at,
  rev_local: d.updated_at,
});

function paraBanco({ pendente, rev_local, ...linha }: Sincronizavel): any {
  if (pendente) linha.server_updated_at = null;
  // O servidor devolve null onde o aparelho não guarda o campo
  if (linha.confianca === null) delete linha.confianca;
  return linha;
}

export function localZettel(base: Local): Local {
  return {
    listar: async (userId) => (await base.listar(userId)).map(paraMotor),
    alterar: (id, fn) =>
      base.alterar(id, (atual) => {
        const novo = fn(atual && paraMotor(atual));
        return novo && paraBanco(novo);
      }),
  };
}
