// Botões "Ver anotações" e "Caderno" das telas de Conteúdos. Só aparece no computador.
import { useNavigate } from 'react-router-dom';
import { useRecursosDesktop } from '@/hooks/useRecursosDesktop';
import { BotaoPaginaDoAssunto } from './BotaoPaginaDoAssunto';
import { CadernoDoAssunto } from './caderno/CadernoDoAssunto';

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
    <span className="inline-flex shrink-0 flex-wrap items-center gap-2">
      <BotaoPaginaDoAssunto
        nomeDoAssunto={nome}
        className={className}
        onClick={() => navigate(`/cerebro/assunto/${tipo}/${id}`)}
      />
      <CadernoDoAssunto tipo={tipo} id={id} nome={nome} className={className} />
    </span>
  );
}
