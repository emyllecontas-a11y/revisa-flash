// Tarefas das anotações para o cartão "O que fazer hoje" (só computador).
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { tarefasDoDia } from '@/lib/notas/marcadores';
import { alterarNota, observarNotas } from '@/services/notas/notasRepositorio';
import type { StudyNote } from '@/services/notas/tipos';
import { localDateStr } from '@/utils/date';

export function useTarefasDeHoje(userId: string | null, ativo: boolean) {
  const [notas, setNotas] = useState<StudyNote[]>([]);
  useEffect(() => {
    if (!userId || !ativo) return setNotas([]);
    let parar = () => {};
    let vivo = true;
    observarNotas(userId, (n) => vivo && setNotas(n))
      .then((fn) => (vivo ? (parar = fn) : fn()))
      .catch(() => {});
    return () => {
      vivo = false;
      parar();
    };
  }, [userId, ativo]);

  const marcar = (id: string, quando: string | null) =>
    alterarNota(userId!, id, { tarefa_feita_em: quando }).catch(() => toast.error('Não foi possível salvar.'));

  return {
    lista: tarefasDoDia(notas, localDateStr()),
    concluir: (id: string) => {
      void marcar(id, new Date().toISOString());
      toast('Tarefa feita', { action: { label: 'Desfazer', onClick: () => void marcar(id, null) } });
    },
  };
}
