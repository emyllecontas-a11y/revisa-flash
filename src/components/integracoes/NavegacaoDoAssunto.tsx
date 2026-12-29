// Trilha de chips (disciplina › tópico › subtópico) e atalho para o mapa.
import { Link } from 'react-router-dom';
import { ChevronRight, Network } from 'lucide-react';
import type { Assunto } from '@/lib/notas/reconhecerAssuntos';

const CHIP = 'rounded-full border border-border px-2.5 py-1 text-xs font-medium hover:border-primary/50 hover:text-primary';

export function LinkDoMapa({ centro }: { centro?: string }) {
  return (
    <Link to={centro ? `/cerebro/mapa?centro=${encodeURIComponent(centro)}` : '/cerebro/mapa'} className={`inline-flex items-center gap-1.5 ${CHIP}`}>
      <Network className="h-3.5 w-3.5" aria-hidden="true" /> Mapa
    </Link>
  );
}

export function NavegacaoDoAssunto({ assunto, dicionario }: { assunto: Assunto; dicionario: Assunto[] }) {
  const achar = (tipo: Assunto['tipo'], id?: string) => dicionario.find((a) => a.tipo === tipo && a.id === id);
  const trilha = [
    assunto.tipo !== 'disciplina' ? achar('disciplina', assunto.disciplinaId) : undefined,
    assunto.tipo === 'subtopico' ? achar('topico', assunto.topicoId) : undefined,
  ].filter((a): a is Assunto => !!a);

  return (
    <nav aria-label="Trilha do assunto" className="mt-3 flex flex-wrap items-center gap-1.5 text-foreground/70">
      {trilha.map((a) => (
        <span key={a.id} className="inline-flex items-center gap-1.5">
          <Link to={`/cerebro/assunto/${a.tipo}/${a.id}`} className={CHIP}>{a.nome}</Link>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      ))}
      {trilha.length > 0 && <span aria-current="page" className="mr-2 text-xs font-semibold">{assunto.nome}</span>}
      {/* Disciplina não tem linhas próprias no mapa: abre o mapa geral */}
      <LinkDoMapa centro={assunto.tipo === 'disciplina' ? undefined : `a:${assunto.tipo}:${assunto.id}`} />
    </nav>
  );
}
