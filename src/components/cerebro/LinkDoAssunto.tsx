// Botão "Ver anotações" das telas de Conteúdos. Só aparece no computador.
import { useNavigate } from 'react-router-dom';
import { useRecursosDesktop } from '@/hooks/useRecursosDesktop';
import { BotaoPaginaDoAssunto } from './BotaoPaginaDoAssunto';

export function LinkDoAssunto({ tipo, id, nome, className }: {
  tipo: 'disciplina' | 'topico' | 'subtopico';
  id: string;
  nome: string;
  className?: string;
}) {
  const desktop = useRecursosDesktop();
  const navigate = useNavigate();
  if (!desktop) return null;
  return (
    <BotaoPaginaDoAssunto
      nomeDoAssunto={nome}
      className={className}
      onClick={() => navigate(`/cerebro/assunto/${tipo}/${id}`)}
    />
  );
}
