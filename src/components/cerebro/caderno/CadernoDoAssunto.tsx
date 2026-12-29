// Botão "Caderno": abre a página do caderno do assunto.
import { BookOpen } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { AlvoDoCaderno } from '@/services/cadernoDoAssuntoService';

export function CadernoDoAssunto({ tipo, id, nome, className }: {
  tipo: AlvoDoCaderno['tipo'];
  id: string;
  nome: string;
  className?: string;
}) {
  const navigate = useNavigate();
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={() => navigate(`/caderno/${tipo}/${id}`)}
      aria-label={`Abrir caderno de ${nome}`}
      className={cn('h-7 gap-1.5 rounded-full px-2.5 text-xs font-medium shadow-none', className)}
    >
      <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
      Caderno
    </Button>
  );
}
