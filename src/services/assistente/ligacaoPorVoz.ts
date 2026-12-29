// V4: escolhe no aparelho as notas que podem ser ligadas. Funções puras: nada é gravado.
import { extrairTituloNota } from '@/lib/notas/zettelkasten';
import { conceitosDaFicha, ligacoesVisiveis, type AnaliseSalva, type LinkSalvo } from '@/lib/zettel/analise';
import { escolherCandidatas, type FichaIndexavel } from '@/lib/zettel/candidatas';
import { gerarChaveConceito } from '@/lib/zettel/conceitos';
import type { TipoRelacao } from '@/lib/zettel/tipos';
import type { StudyNote } from '@/services/notas/tipos';
import { notasParecidas } from './intencoesV3';

/** Lidos a partir da nota atual. "Repetida" fica no painel próprio. */
export const TIPOS_DE_LIGACAO: [TipoRelacao, string][] = [
  ['mesmo_conceito', 'Mesmo conceito'],
  ['complementa', 'Complementa'],
  ['exemplo_de', 'É exemplo de'],
  ['parte_de', 'Faz parte de'],
  ['causa_de', 'Causa'],
  ['contraste', 'Compare com'],
  ['possivel_contradicao', 'Parecem se contradizer'],
];

export interface Candidata {
  id: string;
  titulo: string;
  /** Sugestão da IA já guardada para o par, se houver. */
  sugestao: { tipo: TipoRelacao; rotulo: string; link: LinkSalvo } | null;
}

interface Entrada {
  origemId: string;
  termo: string;
  /** Só fichas vivas da usuária. */
  fichas: StudyNote[];
  analises: AnaliseSalva[];
  links: LinkSalvo[];
  hashes: Map<string, string>;
}

/** No máximo 5: o que foi citado, depois as sugestões da IA, depois as de assunto parecido. */
export function candidatasParaLigar({ origemId, termo, fichas, analises, links, hashes }: Entrada): Candidata[] {
  const origem = fichas.find((n) => n.id === origemId);
  if (!origem) return [];
  const visiveis = ligacoesVisiveis(origemId, links, hashes);
  const jaLigadas = new Set(visiveis.filter((l) => l.aceita).map((l) => l.outraId));

  const indexar = (n: StudyNote): FichaIndexavel => ({
    id: n.id,
    texto: n.texto,
    chaves: conceitosDaFicha(n.id, analises, links, hashes).flatMap((c) => [
      c.chave,
      ...[...c.sinonimos, ...c.amplos].map(gerarChaveConceito),
    ]),
    assuntos: n.vinculos.filter((v) => !v.sugestao && v.tipo !== 'disciplina').map((v) => v.alvo_id),
  });

  const ids = [
    ...notasParecidas(termo, fichas).map((n) => n.id),
    ...visiveis.filter((l) => !l.aceita).map((l) => l.outraId),
    ...escolherCandidatas(indexar(origem), fichas.map(indexar)),
  ];

  return [...new Set(ids)]
    .filter((id) => id !== origemId && !jaLigadas.has(id))
    .flatMap((id) => {
      const nota = fichas.find((n) => n.id === id);
      if (!nota) return [];
      const s = visiveis.find((l) => l.outraId === id && !l.aceita && l.tipo !== 'possivel_duplicata');
      return [{
        id,
        titulo: extrairTituloNota(nota.texto, id),
        sugestao: s ? { tipo: s.tipo, rotulo: s.rotulo, link: s.link } : null,
      }];
    })
    .slice(0, 5);
}

/** A ligação a ser aceita. Mantendo o tipo sugerido, mantém também o sentido da sugestão. */
export function montarLigacao(userId: string, origemId: string, candidata: Candidata, tipo: TipoRelacao): LinkSalvo {
  if (candidata.sugestao?.tipo === tipo) return candidata.sugestao.link;
  // id, datas e hashes são preenchidos na hora de gravar a decisão
  return {
    id: '', user_id: userId, nota_a: origemId, nota_b: candidata.id, conceito: '', tipo,
    registro: 'decisao', estado: 'aceita', created_at: '', updated_at: '', is_deleted: false,
  };
}
