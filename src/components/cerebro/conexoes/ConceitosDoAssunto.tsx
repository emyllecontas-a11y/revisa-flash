// Seção "Conceitos deste assunto" da página do assunto.
import { conceitosDaFicha } from '@/lib/zettel/analise';
import { acharNoCatalogo } from '@/lib/zettel/conceitos';
import type { ConceitoNota } from '@/lib/zettel/tipos';
import { ChipDeConceito } from './ChipDeConceito';
import { useConexoes } from './useConexoes';

export function ConceitosDoAssunto({
  userId,
  notaIds,
  assuntoId,
}: {
  userId: string;
  notaIds: string[];
  assuntoId: string;
}) {
  const dados = useConexoes(userId);
  const porChave = new Map<string, ConceitoNota>();
  for (const id of notaIds) {
    for (const c of conceitosDaFicha(id, dados.analises, dados.links, dados.hashes)) {
      if (acharNoCatalogo(c.nomeOriginal, dados.dicionario)?.id !== assuntoId) porChave.set(c.chave, c);
    }
  }
  const conceitos = [...porChave.values()].sort((a, b) => a.nomeOriginal.localeCompare(b.nomeOriginal, 'pt-BR'));

  return (
    <section className="rf-card p-5">
      <h2 className="font-display text-base font-semibold text-foreground">Conceitos deste assunto</h2>
      {dados.erro ? (
        <p role="alert" className="mt-2 text-xs text-destructive">Não foi possível ler os conceitos.</p>
      ) : dados.carregando ? (
        <p role="status" className="mt-2 text-xs text-foreground/55">Carregando...</p>
      ) : conceitos.length === 0 ? (
        <p className="mt-2 text-xs leading-relaxed text-foreground/55">
          Nenhum conceito ainda. Abra uma anotação em "Conexões" e peça a análise.
        </p>
      ) : (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {conceitos.map((c) => (
            <ChipDeConceito key={c.chave} conceito={c} dicionario={dados.dicionario} />
          ))}
        </div>
      )}
    </section>
  );
}
