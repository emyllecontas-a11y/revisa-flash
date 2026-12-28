// Liga os dados locais (anotações, catálogo, análises e ligações) às telas de conexões.
import { useEffect, useRef, useState } from 'react';
import { sha256, type AnaliseSalva, type LinkSalvo } from '@/lib/zettel/analise';
import type { Assunto } from '@/lib/notas/reconhecerAssuntos';
import { observarNotas } from '@/services/notas/notasRepositorio';
import { observarDicionario } from '@/services/notas/dicionarioDeAssuntos';
import type { StudyNote } from '@/services/notas/tipos';
import { observarZettel } from '@/services/zettel/repositorio';
import { ehFicha } from '@/services/zettel/analisar';

export interface DadosDeConexoes {
  carregando: boolean;
  erro: boolean;
  notas: StudyNote[];
  dicionario: Assunto[];
  analises: AnaliseSalva[];
  links: LinkSalvo[];
  /** Hash do texto atual de cada ficha viva. */
  hashes: Map<string, string>;
}

export function useConexoes(userId: string): DadosDeConexoes {
  const [notas, setNotas] = useState<StudyNote[] | null>(null);
  const [dicionario, setDicionario] = useState<Assunto[] | null>(null);
  const [zettel, setZettel] = useState<{ analises: AnaliseSalva[]; links: LinkSalvo[] } | null>(null);
  const [hashes, setHashes] = useState<Map<string, string> | null>(null);
  const [erro, setErro] = useState(false);
  const cache = useRef(new Map<string, string>());

  useEffect(() => {
    let vivo = true;
    const paradas: (() => void)[] = [];
    const ligar = (inscricao: Promise<() => void>) =>
      inscricao
        .then((parar) => (vivo ? void paradas.push(parar) : parar()))
        .catch(() => vivo && setErro(true));
    void ligar(observarNotas(userId, (n) => vivo && setNotas(n)));
    void ligar(observarDicionario(userId, (d) => vivo && setDicionario(d)));
    void ligar(observarZettel(userId, (z) => vivo && setZettel(z)));
    return () => {
      vivo = false;
      paradas.forEach((p) => p());
    };
  }, [userId]);

  useEffect(() => {
    if (!notas) return;
    let vivo = true;
    void (async () => {
      const novos = new Map<string, string>();
      for (const n of notas.filter(ehFicha)) {
        let hash = cache.current.get(n.texto);
        if (!hash) {
          hash = await sha256(n.texto);
          cache.current.set(n.texto, hash);
        }
        novos.set(n.id, hash);
      }
      if (vivo) setHashes(novos);
    })().catch(() => vivo && setErro(true));
    return () => {
      vivo = false;
    };
  }, [notas]);

  return {
    carregando: !erro && (!notas || !zettel || !hashes || !dicionario),
    erro,
    notas: notas ?? [],
    dicionario: dicionario ?? [],
    analises: zettel?.analises ?? [],
    links: zettel?.links ?? [],
    hashes: hashes ?? new Map(),
  };
}
