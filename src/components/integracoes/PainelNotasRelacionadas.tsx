// "Notas deste assunto": só leitura. Só lê as anotações depois que o painel é aberto.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { NotebookText } from 'lucide-react';
import { useRecursosDesktop } from '@/hooks/useRecursosDesktop';
import { notasRelacionadas, type AssuntoDaTela } from '@/lib/integracoes/relacionadas';
import type { Assunto } from '@/lib/notas/reconhecerAssuntos';
import { extrairTituloNota } from '@/lib/notas/zettelkasten';
import { observarDicionario } from '@/services/notas/dicionarioDeAssuntos';
import { observarNotas } from '@/services/notas/notasRepositorio';
import type { StudyNote } from '@/services/notas/tipos';

interface Props extends AssuntoDaTela {
  userId: string | null | undefined;
  maximo?: number;
  /** Notas que a tela já mostra. */
  ocultar?: string[];
  className?: string;
}

function Lista({ userId, maximo = 5, ocultar, ...tela }: Omit<Props, 'userId' | 'className'> & { userId: string }) {
  const [notas, setNotas] = useState<StudyNote[] | null>(null);
  const [dicionario, setDicionario] = useState<Assunto[] | null>(null);
  const [erro, setErro] = useState(false);
  const [todas, setTodas] = useState(false);

  useEffect(() => {
    let vivo = true;
    const paradas: (() => void)[] = [];
    const ligar = (inscricao: Promise<() => void>) =>
      void inscricao
        .then((parar) => (vivo ? void paradas.push(parar) : parar()))
        .catch(() => vivo && setErro(true));
    ligar(observarNotas(userId, (n) => vivo && setNotas(n)));
    ligar(observarDicionario(userId, (d) => vivo && setDicionario(d)));
    return () => {
      vivo = false;
      paradas.forEach((p) => p());
    };
  }, [userId]);

  if (erro) return <p role="alert" className="text-destructive">Não consegui ler suas anotações.</p>;
  if (!notas || !dicionario) return <p role="status" className="text-muted-foreground">Procurando notas...</p>;

  const achadas = notasRelacionadas(userId, tela, notas, dicionario).filter((n) => !ocultar?.includes(n.id));
  if (!achadas.length) return <p className="text-muted-foreground">Nenhuma nota sobre este assunto ainda.</p>;

  return (
    <>
      <ul className="space-y-1">
        {(todas ? achadas : achadas.slice(0, maximo)).map((n) => (
          <li key={n.id}>
            <Link to={`/cerebro/nota/${n.id}`} className="block truncate rounded-lg px-2 py-1.5 hover:bg-primary/10 hover:text-primary">
              {extrairTituloNota(n.texto, n.id)}
            </Link>
          </li>
        ))}
      </ul>
      {!todas && achadas.length > maximo && (
        <button type="button" onClick={() => setTodas(true)} className="mt-1 px-2 text-xs font-semibold text-primary">
          Ver todas ({achadas.length})
        </button>
      )}
    </>
  );
}

export function PainelNotasRelacionadas({ userId, className = '', ...resto }: Props) {
  const desktop = useRecursosDesktop();
  const [aberto, setAberto] = useState(false);
  if (!desktop || !userId) return null;

  return (
    <details className={`rounded-xl border border-border bg-surface p-3 text-sm ${className}`} onToggle={(e) => setAberto(e.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold">
        <NotebookText aria-hidden="true" className="mr-2 inline h-4 w-4 text-primary" />
        Notas deste assunto
      </summary>
      {aberto && (
        <div className="mt-2">
          <Lista userId={userId} {...resto} />
        </div>
      )}
    </details>
  );
}
