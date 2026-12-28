import { Link } from 'react-router-dom';
import { Network, ArrowUpRight, ArrowDownLeft, AlertCircle, Copy } from 'lucide-react';
import type { VizinhancaNota, PossivelDuplicata } from '@/lib/notas/zettelkasten';

interface PainelVizinhancaProps {
  vizinhanca: VizinhancaNota;
  duplicatas: PossivelDuplicata[];
}

export function PainelVizinhanca({ vizinhanca, duplicatas }: PainelVizinhancaProps) {
  const temAlgo =
    vizinhanca.saida.length > 0 ||
    vizinhanca.entrada.length > 0 ||
    vizinhanca.quebradas.length > 0 ||
    duplicatas.length > 0;

  if (!temAlgo) {
    return (
      <div className="rounded-lg border border-border/60 bg-card/40 p-4 text-xs text-muted-foreground">
        <div className="flex items-center gap-2 font-medium text-foreground mb-1">
          <Network className="h-4 w-4 text-primary" />
          <span>Vizinhança (Zettelkasten)</span>
        </div>
        Nenhuma ligação ou duplicata detectada para esta nota ainda. Escreva wikilinks como <code className="bg-muted px-1 py-0.5 rounded">[[Título da Nota]]</code> ou cite o título de outra nota.
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border/80 bg-card p-4 text-xs space-y-4 shadow-xs">
      <div className="flex items-center gap-2 font-semibold text-foreground border-b border-border/40 pb-2">
        <Network className="h-4 w-4 text-primary" />
        <span>Vizinhança e Ligações</span>
      </div>

      {/* Saída */}
      {vizinhanca.saida.length > 0 && (
        <div>
          <span className="font-medium text-muted-foreground flex items-center gap-1 mb-1.5">
            <ArrowUpRight className="h-3.5 w-3.5 text-primary" /> Aponta para ({vizinhanca.saida.length}):
          </span>
          <div className="flex flex-wrap gap-1.5">
            {vizinhanca.saida.map((s) => (
              <Link
                key={s.notaId}
                to={`/cerebro/nota/${s.notaId}`}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-secondary/80 hover:bg-secondary text-secondary-foreground font-medium transition-colors"
              >
                {s.titulo}
                <span className="text-[10px] text-muted-foreground">({s.tipo})</span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Entrada (Backlinks) */}
      {vizinhanca.entrada.length > 0 && (
        <div>
          <span className="font-medium text-muted-foreground flex items-center gap-1 mb-1.5">
            <ArrowDownLeft className="h-3.5 w-3.5 text-chart-2" /> Citada por / Backlinks ({vizinhanca.entrada.length}):
          </span>
          <div className="flex flex-wrap gap-1.5">
            {vizinhanca.entrada.map((e) => (
              <Link
                key={e.notaId}
                to={`/cerebro/nota/${e.notaId}`}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-secondary/80 hover:bg-secondary text-secondary-foreground font-medium transition-colors"
              >
                {e.titulo}
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Ligações quebradas */}
      {vizinhanca.quebradas.length > 0 && (
        <div>
          <span className="font-medium text-amber-500 flex items-center gap-1 mb-1.5">
            <AlertCircle className="h-3.5 w-3.5" /> Ligações quebradas:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {vizinhanca.quebradas.map((q, i) => (
              <span key={i} className="px-2 py-1 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                [[{q}]] (inexistente)
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Duplicatas */}
      {duplicatas.length > 0 && (
        <div>
          <span className="font-medium text-destructive flex items-center gap-1 mb-1.5">
            <Copy className="h-3.5 w-3.5" /> Possíveis duplicatas ({duplicatas.length}):
          </span>
          <div className="space-y-1.5">
            {duplicatas.map((d) => (
              <div key={d.notaId} className="flex items-center justify-between p-1.5 rounded bg-muted/60 border border-border/40">
                <Link to={`/cerebro/nota/${d.notaId}`} className="font-medium hover:underline text-foreground">
                  {d.titulo}
                </Link>
                <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-destructive/10 text-destructive font-semibold">
                  {d.status === 'identica' ? 'Idêntica' : `Similar (${Math.round(d.similaridade * 100)}%)`}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
