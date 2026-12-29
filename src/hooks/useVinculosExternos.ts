// Lê ligações, erros e catálogo do aparelho. Só leitura; toda consulta filtra o usuário.
import { useEffect, useState } from 'react';
import { getDb } from '@/lib/db';
import type { ErroLido } from '@/lib/integracoes/cardsRelacionados';
import type { RefSalva } from '@/lib/integracoes/tipos';
import type { Assunto } from '@/lib/notas/reconhecerAssuntos';
import { observarRefs } from '@/services/integracoes/refsRepositorio';
import { observarDicionario } from '@/services/notas/dicionarioDeAssuntos';

export function useVinculosExternos(userId: string) {
  const [refs, setRefs] = useState<RefSalva[] | null>(null);
  const [erros, setErros] = useState<ErroLido[] | null>(null);
  const [dicionario, setDicionario] = useState<Assunto[] | null>(null);
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    let vivo = true;
    const paradas: (() => void)[] = [];
    const ligar = (inscricao: Promise<() => void>) =>
      void inscricao
        .then((parar) => (vivo ? void paradas.push(parar) : parar()))
        .catch(() => vivo && setFalhou(true));

    ligar(observarRefs(userId, (r) => vivo && setRefs(r)));
    ligar(observarDicionario(userId, (d) => vivo && setDicionario(d)));
    ligar(
      getDb().then((db: any) => {
        const inscricao = db.errors
          .find({ selector: { user_id: userId } })
          .$.subscribe((docs: any[]) => vivo && setErros(docs.map((d) => d.toJSON())));
        return () => inscricao.unsubscribe();
      }),
    );

    return () => {
      vivo = false;
      paradas.forEach((p) => p());
    };
  }, [userId]);

  return {
    carregando: !refs || !erros || !dicionario,
    erro: falhou,
    refs: refs ?? [],
    erros: erros ?? [],
    dicionario: dicionario ?? [],
  };
}
