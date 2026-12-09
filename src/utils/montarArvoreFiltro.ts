// src/utils/montarArvoreFiltro.ts
//
// Monta a árvore do filtro SOMENTE com o que existe no banco. A lista padrão
// (taxonomiaService) serve apenas para decidir a ORDEM.
import type { TaxonomiaDisciplina } from '@/services/taxonomiaService';
import type { FacetasBanco } from '@/services/bancoQuestoesRemoto';

export interface NoFiltro {
  /** Nome exatamente como está no banco (é o valor usado para filtrar). */
  nome: string;
  qtd: number;
  filhos: NoFiltro[];
  /** Pares do banco que este item representa, quando a tela reorganiza a árvore. */
  reais?: import('@/services/bancoQuestoesRemoto').CaminhoTopico[];
}

/** Ignora maiúsculas, acentos e espaços sobrando. Usado só para comparar a ordem. */
function normalizar(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Posição do nome na lista padrão. Nomes cortados com "..." casam pelo começo. */
function posicao(nome: string, ordem: string[]): number {
  const n = normalizar(nome);
  let i = ordem.indexOf(n);
  if (i === -1 && n.endsWith('...')) {
    const comeco = n.slice(0, -3).trim();
    if (comeco) i = ordem.findIndex((o) => o.startsWith(comeco));
  }
  return i === -1 ? Number.MAX_SAFE_INTEGER : i;
}

function ordenar(nos: NoFiltro[], nomesDaLista: string[]): NoFiltro[] {
  const ordem = nomesDaLista.map(normalizar);
  return nos.sort(
    (a, b) =>
      posicao(a.nome, ordem) - posicao(b.nome, ordem) ||
      a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true })
  );
}

function filho(lista: NoFiltro[], nome: string): NoFiltro {
  let no = lista.find((x) => x.nome === nome);
  if (!no) {
    no = { nome, qtd: 0, filhos: [] };
    lista.push(no);
  }
  return no;
}

export function montarArvoreFiltro(
  linhas: FacetasBanco['hierarquia'],
  taxonomia: TaxonomiaDisciplina[]
): NoFiltro[] {
  const raiz: NoFiltro[] = [];
  for (const l of linhas) {
    const qtd = Number(l.qtd) || 0;
    if (qtd <= 0) continue;
    const disciplina = filho(raiz, l.disciplina);
    const materia = filho(disciplina.filhos, l.materia);
    const assunto = filho(materia.filhos, l.assunto);
    disciplina.qtd += qtd;
    materia.qtd += qtd;
    assunto.qtd += qtd;
  }

  const mesmo = (a: string, b: string) => normalizar(a) === normalizar(b);

  for (const d of raiz) {
    const td = taxonomia.find((t) => mesmo(t.disciplina, d.nome));
    for (const m of d.filhos) {
      const tm = td?.materias.find((x) => mesmo(x.nome, m.nome));
      ordenar(
        m.filhos,
        (tm?.topicos ?? []).flatMap((t) => [t.nome, ...t.subtopicos])
      );
    }
    ordenar(d.filhos, (td?.materias ?? []).map((x) => x.nome));
  }
  return ordenar(
    raiz,
    taxonomia.map((t) => t.disciplina)
  );
}
