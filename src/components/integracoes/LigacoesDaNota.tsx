// Notas ligadas a um card, erro ou questão. Só grava no clique em Ligar, Recusar ou Desfazer.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { separarPorRefs } from '@/lib/integracoes/refs';
import type { AlvoDaRef, RefSalva } from '@/lib/integracoes/tipos';
import { extrairTituloNota } from '@/lib/notas/zettelkasten';
import { desfazerRef, gravarRef, observarRefs } from '@/services/integracoes/refsRepositorio';
import type { StudyNote } from '@/services/notas/tipos';

interface Props {
  userId: string;
  alvo: AlvoDaRef;
  sugeridas: StudyNote[];
  notas: StudyNote[];
}

function Titulo({ nota }: { nota: StudyNote }) {
  return (
    <Link to={`/cerebro/nota/${nota.id}`} className="min-w-0 flex-1 truncate rounded px-1 py-1 hover:text-primary">
      {extrairTituloNota(nota.texto, nota.id)}
    </Link>
  );
}

export function LigacoesDaNota({ userId, alvo, sugeridas, notas }: Props) {
  const [refs, setRefs] = useState<RefSalva[] | null>(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [busca, setBusca] = useState('');
  const [todas, setTodas] = useState(false);

  useEffect(() => {
    let vivo = true;
    let parar: (() => void) | undefined;
    observarRefs(userId, (r) => vivo && setRefs(r))
      .then((p) => (vivo ? (parar = p) : p()))
      .catch(() => vivo && setErro('Não consegui ler suas ligações.'));
    return () => {
      vivo = false;
      parar?.();
    };
  }, [userId]);

  if (!refs) return <p role={erro ? 'alert' : 'status'}>{erro || 'Procurando notas...'}</p>;

  const { ligadas, sugestoes } = separarPorRefs(userId, alvo, sugeridas, refs, notas);
  const termo = busca.trim().toLowerCase();
  const encontradas = termo
    ? notas
        .filter((n) => !n.is_deleted && !n.conflito_de && n.texto.toLowerCase().includes(termo))
        .filter((n) => !ligadas.some((l) => l.nota.id === n.id))
        .slice(0, 5)
    : [];

  const executar = async (acao: () => Promise<void>) => {
    setOcupado(true);
    setErro('');
    try {
      await acao();
    } catch {
      setErro('Não foi possível salvar. Tente de novo.');
    } finally {
      setOcupado(false);
    }
  };
  const ligar = (n: StudyNote, origem: 'manual' | 'local') =>
    void executar(() => gravarRef(userId, n, alvo, 'aceita', origem));

  return (
    <div className="space-y-2">
      {ligadas.length > 0 && (
        <ul aria-label="Notas ligadas" className="space-y-1">
          {ligadas.map(({ nota, refId }) => (
            <li key={nota.id} className="flex items-center gap-2">
              <Titulo nota={nota} />
              {refId ? (
                <Button type="button" size="sm" variant="ghost" disabled={ocupado} onClick={() => void executar(() => desfazerRef(userId, refId))}>
                  Desfazer
                </Button>
              ) : (
                <span className="text-xs text-muted-foreground">deste erro</span>
              )}
            </li>
          ))}
        </ul>
      )}

      {sugestoes.length > 0 && (
        <>
          <p className="text-xs font-semibold text-muted-foreground">Sugestões pelo assunto</p>
          <ul className="space-y-1">
            {(todas ? sugestoes : sugestoes.slice(0, 3)).map((n) => (
              <li key={n.id} className="flex items-center gap-2 rounded-lg border border-dashed border-border px-1">
                <Titulo nota={n} />
                <Button type="button" size="sm" variant="outline" disabled={ocupado} onClick={() => ligar(n, 'local')}>
                  Ligar
                </Button>
                <Button type="button" size="sm" variant="ghost" disabled={ocupado} onClick={() => void executar(() => gravarRef(userId, n, alvo, 'recusada', 'local'))}>
                  Recusar
                </Button>
              </li>
            ))}
          </ul>
          {!todas && sugestoes.length > 3 && (
            <button type="button" onClick={() => setTodas(true)} className="px-1 text-xs font-semibold text-primary">
              Ver todas ({sugestoes.length})
            </button>
          )}
        </>
      )}

      {!ligadas.length && !sugestoes.length && <p className="text-muted-foreground">Nenhuma nota sobre este assunto ainda.</p>}

      <input
        aria-label="Procurar uma nota para ligar"
        placeholder="Ligar outra nota: digite uma palavra"
        className="w-full rounded-md border border-border bg-background p-2 text-sm"
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        // As teclas não acionam os atalhos da tela
        onKeyDown={(e) => e.stopPropagation()}
      />
      {encontradas.map((n) => (
        <div key={n.id} className="flex items-center gap-2">
          <Titulo nota={n} />
          <Button type="button" size="sm" variant="outline" disabled={ocupado} onClick={() => ligar(n, 'manual')}>
            Ligar
          </Button>
        </div>
      ))}
      {erro && <p role="alert" className="text-destructive">{erro}</p>}
    </div>
  );
}
