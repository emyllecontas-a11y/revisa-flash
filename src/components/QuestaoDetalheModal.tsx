// src/components/QuestaoDetalheModal.tsx
// Mostra uma questão completa (todas as alternativas, gabarito e comentário) só para leitura.
// Usado pelo Caderno de erros e pela lista de favoritas.

import { useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Eye, Loader2, X } from 'lucide-react';
import { QuestaoCard } from '@/components/QuestaoCard';
import { BotaoComentarios } from '@/components/ComentariosQuestao';
import { useComentarioQuestao } from '@/hooks/useComentarioQuestao';
import { chaveDaQuestao } from '@/services/questaoComentariosService';
import type { QuestaoCompleta } from '@/services/questaoLocalService';

interface Props {
  titulo: string;
  questao: QuestaoCompleta | null;
  carregando?: boolean;
  /** Letra que a pessoa marcou (quando vem do caderno de erros). */
  suaResposta?: string | null;
  /** false: o gabarito só aparece quando a pessoa pedir. */
  revelarDeInicio?: boolean;
  /** Conteúdo extra abaixo da questão (anotações, botões...). */
  children?: ReactNode;
  onClose: () => void;
}

export function QuestaoDetalheModal({
  titulo, questao, carregando, suaResposta = null, revelarDeInicio = true, children, onClose,
}: Props) {
  const [revelar, setRevelar] = useState(revelarDeInicio);
  const chave = useMemo(
    () => questao
      ? chaveDaQuestao({ questaoId: questao.bancoId, enunciado: questao.enunciado, alternativas: questao.alternativas })
      : null,
    [questao],
  );
  const { comentario } = useComentarioQuestao(questao?.bancoId, questao?.comentario, true);

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto bg-background/80 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div className="w-full max-w-3xl space-y-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-surface px-4 py-2">
          <h3 className="truncate font-display text-sm font-semibold">{titulo}</h3>
          <div className="flex items-center gap-2">
            {questao && <BotaoComentarios chave={chave} comentarioOficial={comentario} />}
            <button onClick={onClose} aria-label="Fechar" className="grid h-10 w-10 place-items-center rounded-xl border border-border hover:bg-surface-2">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {carregando ? (
          <div className="flex justify-center rounded-2xl border border-border bg-surface p-10">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : questao ? (
          <QuestaoCard
            numero={1}
            total={1}
            ano={questao.ano}
            area={questao.area}
            instituicao={questao.banca}
            enunciado={questao.enunciado}
            imagens={questao.imagemUrl ? [questao.imagemUrl] : []}
            tipo={questao.tipo}
            alternativas={questao.alternativas}
            selecionada={revelar ? suaResposta : null}
            correta={revelar ? questao.correta : null}
            comentario={revelar ? comentario : null}
            revelar={revelar}
            onSelecionar={() => {}}
          />
        ) : null}

        {questao && !revelar && (
          <button onClick={() => setRevelar(true)} className="mx-auto flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground">
            <Eye className="h-4 w-4" /> Mostrar gabarito
          </button>
        )}

        {children}
      </div>
    </div>,
    document.body,
  );
}
