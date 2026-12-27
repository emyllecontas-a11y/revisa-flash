// src/hooks/useComentarioQuestao.ts
import { useState, useEffect } from 'react';
import { buscarComentarioSobDemanda } from '@/services/bancoQuestoesService';

/**
 * Carrega o comentário de uma questão sob demanda.
 *
 * - Se `comentarioLocal` já tem valor, retorna ele (sem rede).
 * - Se não, busca (IndexedDB e depois Supabase).
 * - Se `enabled=false`, não busca (usa para adiar até o usuário revelar).
 *
 * O cache é feito pelo `buscarComentarioSobDemanda` (service). O resultado fica
 * guardado junto com o id da questão: ao voltar para uma questão, ele reaparece.
 */
export function useComentarioQuestao(
  questaoId: string | null | undefined,
  comentarioLocal: string | null | undefined,
  enabled: boolean = true
) {
  const [remoto, setRemoto] = useState<{ id: string; comentario: string | null; erro: string | null } | null>(null);
  const temLocal = !!comentarioLocal?.trim();

  useEffect(() => {
    if (!enabled || temLocal || !questaoId) return;
    let cancelado = false;

    buscarComentarioSobDemanda(questaoId)
      .then((res) => {
        if (cancelado) return;
        setRemoto({
          id: questaoId,
          comentario: res.success ? res.comentario : null,
          erro: res.success ? null : res.error || 'Erro ao carregar comentário',
        });
      })
      .catch((e) => {
        if (!cancelado) setRemoto({ id: questaoId, comentario: null, erro: e?.message || 'Erro inesperado' });
      });

    return () => { cancelado = true; };
  }, [questaoId, temLocal, enabled]);

  const atual = remoto && remoto.id === questaoId ? remoto : null;
  return {
    comentario: temLocal ? comentarioLocal! : atual?.comentario ?? null,
    loading: enabled && !temLocal && !!questaoId && !atual,
    erro: temLocal ? null : atual?.erro ?? null,
  };
}
