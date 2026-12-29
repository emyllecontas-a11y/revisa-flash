// Botão do card na lista de cards: abre as notas relacionadas. Não altera o card.
import { useState } from 'react';
import { NotebookText } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useRecursosDesktop } from '@/hooks/useRecursosDesktop';
import { PainelNotasRelacionadas } from './PainelNotasRelacionadas';

interface Props {
  userId: string | null | undefined;
  card: { id: string; front: string; back: string };
  disciplina?: string | null;
  topico?: string | null;
}

export function NotasDoCard({ userId, card, disciplina, topico }: Props) {
  const desktop = useRecursosDesktop();
  const [aberto, setAberto] = useState(false);
  if (!desktop || !userId) return null;

  return (
    <>
      <button type="button" onClick={() => setAberto(true)} className="rfm-icon-btn" aria-label="Notas relacionadas" title="Notas relacionadas">
        <NotebookText className="h-3.5 w-3.5" />
      </button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="max-h-[80dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Notas deste card</DialogTitle>
          </DialogHeader>
          <PainelNotasRelacionadas
            userId={userId}
            disciplinaNome={disciplina}
            topicoNome={topico}
            texto={`${card.front} ${card.back}`}
            vinculo={{ tipo: 'card', id: card.id }}
            inicialAberto
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
