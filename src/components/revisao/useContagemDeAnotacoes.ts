import { useEffect, useState } from 'react';
import { observarNotas } from '@/services/notas/notasRepositorio';

/** Quantas anotações cada assunto tem ("topico:<id>" → n). Sugestões não contam. */
export function useContagemDeAnotacoes(userId: string | null) {
  const [contagem, setContagem] = useState<Map<string, number>>(new Map());
  useEffect(() => {
    if (!userId) return;
    let vivo = true;
    let parar = () => {};
    observarNotas(userId, (notas) => {
      const nova = new Map<string, number>();
      for (const n of notas) {
        if (n.conflito_de) continue;
        for (const v of n.vinculos) {
          if (!v.sugestao) nova.set(`${v.tipo}:${v.alvo_id}`, (nova.get(`${v.tipo}:${v.alvo_id}`) ?? 0) + 1);
        }
      }
      if (vivo) setContagem(nova);
    })
      .then((fn) => (vivo ? (parar = fn) : fn()))
      .catch(() => {});
    return () => {
      vivo = false;
      parar();
    };
  }, [userId]);
  return contagem;
}
