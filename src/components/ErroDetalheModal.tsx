// src/components/ErroDetalheModal.tsx
// Abre um erro do caderno com a questão completa: todas as alternativas,
// a que a pessoa marcou, a correta e o comentário.

import { PainelNotasRelacionadas } from '@/components/integracoes/PainelNotasRelacionadas';
import { useAppUser } from '@/contexts/UserContext';
import { useEffect, useState } from 'react';
import { Pencil } from 'lucide-react';
import { QuestaoDetalheModal } from '@/components/QuestaoDetalheModal';
import { alternativasDaQuestao, buscarQuestaoLocal, type QuestaoCompleta } from '@/services/questaoLocalService';
import { textoSimples } from '@/lib/textoHtml';
import type { ErrorRecord } from '@/contexts/ErrorContext';

/** "B", "B) texto", "Certo" -> letra da alternativa. Resposta escrita à mão -> null. */
export function letraDaResposta(resposta: string | null | undefined): string | null {
  const t = textoSimples(resposta);
  if (/^certo$/i.test(t)) return 'C';
  if (/^errado$/i.test(t)) return 'E';
  return t.match(/^([A-Ea-e])(\)|$)/)?.[1].toUpperCase() ?? null;
}

/** Monta a questão com o que o próprio erro guardou; o que faltar vem do banco/lista. */
async function montarQuestao(erro: ErrorRecord): Promise<QuestaoCompleta | null> {
  const temAlternativas = !!erro.alternativas?.length || erro.tipo_questao === 'certo_errado';
  const origem = await buscarQuestaoLocal(erro.questao_origem_id, erro.question);
  if (!temAlternativas) return origem;

  const tipo = erro.tipo_questao === 'certo_errado' ? 'certo_errado' : 'multipla_escolha';
  const correta =
    erro.alternativas?.find((a) => a.correta)?.letra?.toUpperCase() ??
    letraDaResposta(erro.correctAnswer) ??
    origem?.correta ?? null;

  return {
    bancoId: origem?.bancoId ?? null,
    enunciado: erro.question,
    tipo,
    alternativas: alternativasDaQuestao(tipo, erro.alternativas),
    correta,
    comentario: erro.comentario_geral || origem?.comentario || null,
    imagemUrl: erro.imagem_url || origem?.imagemUrl || null,
    area: origem?.area ?? null,
    banca: origem?.banca ?? null,
    ano: origem?.ano ?? null,
  };
}

interface Props {
  erro: ErrorRecord;
  onClose: () => void;
  onEditar: () => void;
}

export function ErroDetalheModal({ erro, onClose, onEditar }: Props) {
  const userId = useAppUser().user?.id;
  const [estado, setEstado] = useState<{ questao: QuestaoCompleta | null; carregando: boolean }>({ questao: null, carregando: true });

  useEffect(() => {
    let vivo = true;
    montarQuestao(erro).then((questao) => { if (vivo) setEstado({ questao, carregando: false }); });
    return () => { vivo = false; };
  }, [erro]);

  return (
    <QuestaoDetalheModal
      titulo={erro.topic || 'Erro do caderno'}
      questao={estado.questao}
      carregando={estado.carregando}
      suaResposta={letraDaResposta(erro.yourAnswer)}
      onClose={onClose}
    >
      {!estado.carregando && (
        <div className="space-y-2 rounded-2xl border border-border bg-surface p-4 text-sm">
          {!estado.questao && (
            <>
              <p className="whitespace-pre-wrap break-words">{textoSimples(erro.question)}</p>
              <p className="text-accent">Sua resposta: {textoSimples(erro.yourAnswer) || 'não informada'}</p>
              <p className="text-green-500">Resposta correta: {textoSimples(erro.correctAnswer)}</p>
              {erro.comentario_geral && <p className="whitespace-pre-wrap">{textoSimples(erro.comentario_geral)}</p>}
            </>
          )}
          {erro.comment && (
            <p className="whitespace-pre-wrap"><b>Minha anotação:</b> {erro.comment}</p>
          )}
          <PainelNotasRelacionadas
            userId={userId}
            disciplinaId={erro.discipline_id}
            topicoNome={erro.topic}
            texto={`${textoSimples(erro.question)} ${erro.comment ?? ''}`}
            erroId={erro.id}
            vinculo={{ tipo: 'erro', id: erro.id }}
          />
          <button onClick={onEditar} className="inline-flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-xs font-semibold hover:bg-surface-2">
            <Pencil className="h-3.5 w-3.5" /> Editar erro
          </button>
        </div>
      )}
    </QuestaoDetalheModal>
  );
}
