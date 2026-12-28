// Anotações repetidas (do aparelho ou apontadas pela IA). Nada é juntado nem excluído sozinho.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { Repetida } from '@/lib/zettel/repetidas';
import { alterarNota } from '@/services/notas/notasRepositorio';
import type { StudyNote } from '@/services/notas/tipos';
import { desfazerDecisao, gravarDecisao } from '@/services/zettel/repositorio';

const ORIGEM = { identica: 'Idêntica', parecida: 'Parecida', ia: 'Apontada pela IA, confira' };

export function PainelRepetidas({
  userId,
  nota,
  notas,
  repetidas,
  textoNaoSalvo,
}: {
  userId: string;
  nota: StudyNote;
  notas: StudyNote[];
  repetidas: Repetida[];
  textoNaoSalvo: boolean;
}) {
  const navigate = useNavigate();
  const [aberta, setAberta] = useState<string | null>(null);
  const outra = repetidas.some((r) => r.outraId === aberta) ? notas.find((n) => n.id === aberta) : undefined;

  if (!repetidas.length) return null;

  const falhou = () => void toast.error('Não foi possível salvar sua escolha.');

  const naoERepetida = (outraId: string) =>
    gravarDecisao(userId, { naoRepetida: [nota.id, outraId] }).then(
      (id) =>
        void toast('Marcada como não repetida.', {
          action: { label: 'Desfazer', onClick: () => void desfazerDecisao(userId, id).catch(falhou) },
        }),
      falhou,
    );

  // Mesma exclusão do diário, com desfazer
  const excluir = async (alvo: StudyNote) => {
    try {
      await alterarNota(userId, alvo.id, { is_deleted: true });
    } catch {
      toast.error('Não foi possível excluir.');
      return;
    }
    setAberta(null);
    toast('Anotação excluída', {
      action: {
        label: 'Desfazer',
        onClick: () => void alterarNota(userId, alvo.id, { is_deleted: false }).catch(falhou),
      },
    });
    if (alvo.id === nota.id) navigate(`/cerebro?dia=${nota.dia}`);
  };

  const coluna = (alvo: StudyNote, titulo: string) => {
    const bloqueada = alvo.id === nota.id && textoNaoSalvo;
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
        <p className="text-xs font-semibold text-muted-foreground">{titulo} · {alvo.dia}</p>
        <p className="max-h-64 flex-1 overflow-y-auto whitespace-pre-wrap text-sm text-foreground">{alvo.texto}</p>
        <Button type="button" size="sm" variant="outline" disabled={bloqueada} onClick={() => void excluir(alvo)}>
          Excluir esta
        </Button>
        {bloqueada && <p className="text-xs text-muted-foreground">Salve as alterações antes de excluir.</p>}
      </div>
    );
  };

  return (
    <section className="space-y-2 rounded-lg border border-border/80 bg-card p-4 text-xs" aria-label="Repetidas">
      <h2 className="flex items-center gap-2 border-b border-border/40 pb-2 font-semibold text-foreground">
        <Copy className="h-4 w-4 text-destructive" aria-hidden="true" />
        Parecem repetidas ({repetidas.length})
      </h2>
      <ul className="space-y-2">
        {repetidas.map((r) => (
          <li key={r.outraId} className="space-y-1 rounded-lg border border-border p-2">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{ORIGEM[r.origem]}</p>
            <p className="font-medium text-foreground">{r.titulo}</p>
            {r.justificativa && <p className="text-muted-foreground">{r.justificativa}</p>}
            {r.haDiferenca && <p className="text-warning">Parecidas, mas há diferença.</p>}
            <div className="flex flex-wrap gap-2 pt-1">
              <Button type="button" size="sm" onClick={() => setAberta(r.outraId)}>Abrir as duas</Button>
              <Button type="button" size="sm" variant="outline" onClick={() => void naoERepetida(r.outraId)}>
                Não é repetida
              </Button>
            </div>
          </li>
        ))}
      </ul>

      <Dialog open={!!outra} onOpenChange={(abrir: boolean) => !abrir && setAberta(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Compare as duas anotações</DialogTitle>
            <DialogDescription>Nada é juntado. Excluir pode ser desfeito.</DialogDescription>
          </DialogHeader>
          {outra && (
            <div className="grid gap-3 md:grid-cols-2">
              {coluna(nota, 'Esta anotação')}
              {coluna(outra, 'A outra')}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
