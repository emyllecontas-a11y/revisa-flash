// Leva à página do assunto quando o conceito é do catálogo; senão, à página do conceito.
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import { acharNoCatalogo } from '@/lib/zettel/conceitos';
import type { ConceitoNota } from '@/lib/zettel/tipos';
import type { Assunto } from '@/lib/notas/reconhecerAssuntos';

export function destinoDoConceito(conceito: ConceitoNota, dicionario: Assunto[]): string {
  const assunto = acharNoCatalogo(conceito.nomeOriginal, dicionario);
  return assunto
    ? `/cerebro/assunto/${assunto.tipo}/${assunto.id}`
    : `/cerebro/conceito/${encodeURIComponent(conceito.chave)}`;
}

export function ChipDeConceito({
  conceito,
  dicionario,
  onRecusar,
}: {
  conceito: ConceitoNota;
  dicionario: Assunto[];
  onRecusar?: () => void;
}) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-dashed border-primary/40 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
      <Link to={destinoDoConceito(conceito, dicionario)} className="hover:underline">
        {conceito.nomeOriginal}
      </Link>
      {onRecusar && (
        <button type="button" onClick={onRecusar} aria-label={`Recusar o conceito ${conceito.nomeOriginal}`}>
          <X className="h-3 w-3" aria-hidden="true" />
        </button>
      )}
    </span>
  );
}
