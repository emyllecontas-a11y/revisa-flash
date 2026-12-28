// Um bloco do diário: salva 0,8 s depois de parar, ao sair do campo e ao desmontar.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Network } from 'lucide-react';
import { BlocoAnotacao } from './BlocoAnotacao';
import { BotaoDitado } from '@/components/flashcards/BotaoDitado';
import type { StudyNote } from '@/services/notas/tipos';
import { useRecursosDesktop } from '@/hooks/useRecursosDesktop';

interface Props {
  nota: StudyNote;
  focar: boolean;
  aoFocar: () => void;
  salvar: (texto: string) => unknown;
  criarDepois: () => void;
  excluir: () => void;
  vinculos?: ReactNode;
  marcadores?: ReactNode;
}

export function BlocoDoDiario({ nota, focar, aoFocar, salvar, criarDepois, excluir, vinculos, marcadores }: Props) {
  const desktop = useRecursosDesktop(); // as fichas são só no computador
  const [valor, setValor] = useState(nota.texto);
  const campo = useRef<HTMLTextAreaElement>(null);
  const rascunho = useRef<string | null>(null); // texto ainda não gravado
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const salvarRef = useRef(salvar);
  salvarRef.current = salvar;

  const gravar = useRef(() => {
    if (timer.current) clearTimeout(timer.current);
    const texto = rascunho.current;
    rascunho.current = null;
    if (texto !== null) void salvarRef.current(texto);
  }).current;

  const mudar = (texto: string) => {
    setValor(texto);
    rascunho.current = texto;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(gravar, 800);
  };

  // Mudança vinda de outra aba ou do servidor, sem pisar no que está sendo digitado
  useEffect(() => {
    if (rascunho.current === null && document.activeElement !== campo.current) setValor(nota.texto);
  }, [nota.texto]);

  useEffect(() => {
    window.addEventListener('pagehide', gravar);
    return () => {
      window.removeEventListener('pagehide', gravar);
      gravar();
    };
  }, [gravar]);

  useEffect(() => {
    if (!focar) return;
    campo.current?.focus();
    aoFocar();
  }, [focar, aoFocar]);

  return (
    <BlocoAnotacao
      ref={campo}
      vinculos={
        desktop && valor.trim() ? (
          <div className="flex flex-wrap items-center gap-2">
            {vinculos}
            <Link
              to={`/cerebro/nota/${nota.id}`}
              className="inline-flex items-center gap-1 text-xs font-medium text-foreground/55 hover:text-primary"
            >
              <Network className="h-3.5 w-3.5" aria-hidden="true" />
              Conexões
            </Link>
          </div>
        ) : (
          vinculos
        )
      }
      marcadores={marcadores}
      valor={valor}
      onChange={(e) => mudar(e.target.value)}
      onBlur={gravar}
      onExcluir={() => {
        gravar();
        excluir();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault();
          gravar();
          criarDepois();
        } else if (e.key === 'Backspace' && !valor) {
          e.preventDefault();
          excluir();
        }
      }}
      ditado={<BotaoDitado textareaRef={campo} valor={valor} onChange={mudar} variante="pilula" />}
    />
  );
}
