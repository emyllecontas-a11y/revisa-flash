// Criar nota de um conceito (com aviso de repetida) ou abrir uma que já existe.
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { notasParecidas } from '@/services/assistente/intencoesV3';
import { observarNotas } from '@/services/notas/notasRepositorio';
import type { StudyNote } from '@/services/notas/tipos';

interface Props {
  userId: string;
  intencao: 'criar_nota_conceito' | 'abrir_nota_existente';
  conceito: string | null;
  /** As telas de nota só existem no computador. */
  podeAbrir: boolean;
  /** No Modo aula não se troca de tela: a nota fica na lista da aula. */
  semSairDaAula?: boolean;
  onCriar: (texto: string) => Promise<{ id: string }>;
  onAbrir: (id: string) => void;
  onDescartar: () => void;
}

const CAMPO = 'w-full rounded-md border border-border bg-background p-2 text-sm text-foreground';

export function ConfirmacaoNota({ userId, intencao, conceito, podeAbrir, semSairDaAula, onCriar, onAbrir, onDescartar }: Props) {
  const [assunto, setAssunto] = useState(conceito ?? '');
  const [notas, setNotas] = useState<StudyNote[] | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [criada, setCriada] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let vivo = true;
    let parar: (() => void) | undefined;
    observarNotas(userId, (n) => vivo && setNotas(n))
      .then((p) => (vivo ? (parar = p) : p()))
      .catch(() => vivo && setErro('Não consegui ler suas anotações.'));
    return () => {
      vivo = false;
      parar?.();
    };
  }, [userId]);

  if (criada) {
    return (
      <p className="text-sm text-foreground" role="status">
        {semSairDaAula
          ? 'Nota criada. Ela está nas anotações desta aula, onde você pode editar.'
          : podeAbrir ? 'Nota criada.' : 'Nota criada. Para escrever na tela dela, use o computador.'}
      </p>
    );
  }

  // Só compara depois de ler as notas, para não criar repetida sem avisar
  const parecidas = notas ? notasParecidas(assunto, notas) : [];

  const criar = async () => {
    setOcupado(true);
    setErro('');
    try {
      const { id } = await onCriar(assunto.trim());
      setCriada(true);
      if (podeAbrir) onAbrir(id);
    } catch {
      setErro('Não foi possível criar a nota.');
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="space-y-2 text-sm text-foreground">
      <p className="font-semibold">{intencao === 'abrir_nota_existente' ? 'Abrir qual nota?' : 'Criar nota nova?'}</p>
      <input aria-label="Assunto da nota" className={CAMPO} placeholder="Qual assunto?" value={assunto} onChange={(e) => setAssunto(e.target.value)} />

      {parecidas.length > 0 && (
        <>
          <p>Você já tem uma nota parecida:</p>
          <ul className="space-y-1">
            {parecidas.map((n) => (
              <li key={n.id} className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate">{n.titulo}</span>
                {podeAbrir && (
                  <Button type="button" size="sm" variant="outline" onClick={() => onAbrir(n.id)}>
                    Abrir
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {!podeAbrir && (
            <p className="text-xs text-muted-foreground">
              {semSairDaAula ? 'Depois da aula, você pode abri-la no diário.' : 'Para abrir a nota, use o computador.'}
            </p>
          )}
        </>
      )}
      {intencao === 'abrir_nota_existente' && notas && assunto.trim() && !parecidas.length && (
        <p>Não encontrei nota sobre esse assunto.</p>
      )}
      {erro && <p role="alert" className="text-destructive">{erro}</p>}

      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={ocupado || !notas || !assunto.trim()} onClick={() => void criar()}>
          {parecidas.length ? 'Criar outra assim mesmo' : 'Criar nota'}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onDescartar}>
          Descartar
        </Button>
      </div>
    </div>
  );
}
