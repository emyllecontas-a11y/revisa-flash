// Cards e erros ligados a um assunto, conceito ou anotação.
// Funções puras: só leem o que recebem e não alteram nada.
import type { Assunto } from '@/lib/notas/reconhecerAssuntos';
import { gerarChaveConceito } from '@/lib/zettel/conceitos';
import type { StudyNote } from '@/services/notas/tipos';
import type { RefSalva, RefTipo } from './tipos';

/** Nome que um card ou erro pode ter para pertencer ao que está na tela. */
export interface ItemDoEscopo {
  chave: string;
  /** null = vale para qualquer disciplina (conceito). */
  disciplinaId: string | null;
}

export interface CardLido {
  id: string;
  user_id: string;
  deck_id: string;
  front: string;
  back: string;
  topico?: string | null;
  createdAt?: string;
  isDeleted?: boolean;
}

export interface ErroLido {
  id: string;
  user_id: string;
  question: string;
  correctAnswer: string;
  yourAnswer?: string;
  topic?: string | null;
  discipline_id?: string | null;
  comment?: string | null;
  status?: string;
  createdAt?: string;
  isDeleted?: boolean;
}

interface Pedido {
  userId: string;
  escopo: ItemDoEscopo[];
  /** Anotações da tela: as ligações delas também contam. */
  notas: StudyNote[];
  refs: RefSalva[];
  /** Página de disciplina: tudo o que é dela entra. */
  disciplinaInteira?: string | null;
  /** Ficha: o que foi recusado para esta anotação não volta pelo assunto. */
  respeitarRecusas?: boolean;
}

const nomesDe = (a: Assunto): ItemDoEscopo[] =>
  [a.nome, ...a.apelidos]
    .map((nome) => ({ chave: gerarChaveConceito(nome), disciplinaId: a.disciplinaId }))
    .filter((i) => i.chave);

/** Disciplina inclui seus tópicos e subtópicos; tópico inclui seus subtópicos. */
export function escopoDoAssunto(dicionario: Assunto[], tipo: Assunto['tipo'], id: string): ItemDoEscopo[] {
  return dicionario
    .filter(
      (a) =>
        (a.tipo === tipo && a.id === id) ||
        (tipo === 'disciplina' && a.disciplinaId === id) ||
        (tipo === 'topico' && a.topicoId === id),
    )
    .flatMap(nomesDe);
}

export const escopoDoConceito = (nomes: string[]): ItemDoEscopo[] =>
  nomes.map((nome) => ({ chave: gerarChaveConceito(nome), disciplinaId: null })).filter((i) => i.chave);

/** Tópicos e subtópicos confirmados da anotação, mais os conceitos dela. Só a disciplina não liga. */
export function escopoDaNota(nota: StudyNote, dicionario: Assunto[], conceitos: string[] = []): ItemDoEscopo[] {
  const vinculos = nota.vinculos.filter((v) => !v.sugestao && v.tipo !== 'disciplina');
  // Com um subtópico definido, o tópico pai não puxa os outros subtópicos
  const paisComSubtopico = new Set(
    vinculos.map((v) => dicionario.find((a) => a.tipo === 'subtopico' && a.id === v.alvo_id)?.topicoId),
  );
  const doVinculo = vinculos.flatMap((v) =>
    v.tipo === 'topico' && paisComSubtopico.has(v.alvo_id)
      ? dicionario.filter((a) => a.tipo === 'topico' && a.id === v.alvo_id).flatMap(nomesDe)
      : escopoDoAssunto(dicionario, v.tipo, v.alvo_id),
  );
  return [...doVinculo, ...escopoDoConceito(conceitos)];
}

/** Id da disciplina escrita no baralho; null quando não bate com o catálogo. */
export function idDaDisciplina(nome: string | null | undefined, dicionario: Assunto[]): string | null {
  const chave = gerarChaveConceito(nome ?? '');
  if (!chave) return null;
  return (
    dicionario.find((a) => a.tipo === 'disciplina' && nomesDe(a).some((i) => i.chave === chave))?.id ?? null
  );
}

const combina = (escopo: ItemDoEscopo[], nome: string | null | undefined, disciplinaId: string | null | undefined) => {
  const chave = gerarChaveConceito(nome ?? '');
  return (
    !!chave &&
    escopo.some((i) => i.chave === chave && (!i.disciplinaId || !disciplinaId || i.disciplinaId === disciplinaId))
  );
};

const dasNotas = ({ userId, notas }: Pedido) =>
  notas.filter((n) => n.user_id === userId && !n.is_deleted && !n.conflito_de);

/** Ids ligados e recusados pelas decisões dela nas anotações da tela. */
function decisoes(pedido: Pedido, tipo: RefTipo) {
  const ids = new Set(dasNotas(pedido).map((n) => n.id));
  const validas = pedido.refs.filter(
    (r) =>
      r.user_id === pedido.userId && r.ref_tipo === tipo && r.registro === 'decisao' && !r.is_deleted && ids.has(r.nota_id),
  );
  return {
    validas,
    aceitas: new Set(validas.filter((r) => r.estado === 'aceita').map((r) => r.ref_id)),
    recusadas: new Set(validas.filter((r) => r.estado === 'recusada').map((r) => r.ref_id)),
  };
}

/** Ligados por ela vêm primeiro; depois os do assunto, do mais novo para o mais antigo. */
function selecionar<T extends { id: string; user_id: string; createdAt?: string; isDeleted?: boolean }>(
  pedido: Pedido,
  itens: T[],
  ligados: Set<string>,
  recusados: Set<string>,
  doAssunto: (item: T) => boolean,
): T[] {
  return itens
    .filter((x) => x.user_id === pedido.userId && !x.isDeleted)
    .filter((x) => ligados.has(x.id) || (!(pedido.respeitarRecusas && recusados.has(x.id)) && doAssunto(x)))
    .sort(
      (a, b) =>
        Number(ligados.has(b.id)) - Number(ligados.has(a.id)) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''),
    );
}

export function cardsRelacionados<T extends CardLido>(
  pedido: Pedido & { cards: T[]; disciplinaDoBaralho: (deckId: string) => string | null },
): T[] {
  const { aceitas, recusadas } = decisoes(pedido, 'card');
  return selecionar(pedido, pedido.cards, aceitas, recusadas, (card) => {
    const disciplinaId = pedido.disciplinaDoBaralho(card.deck_id);
    if (pedido.disciplinaInteira && disciplinaId === pedido.disciplinaInteira) return true;
    return combina(pedido.escopo, card.topico, disciplinaId);
  });
}

export function errosRelacionados<T extends ErroLido>(pedido: Pedido & { erros: T[] }): T[] {
  const { validas, aceitas, recusadas } = decisoes(pedido, 'erro');
  // Erro criado a partir de uma anotação, a não ser que ela tenha desfeito essa ligação
  for (const n of dasNotas(pedido)) {
    if (n.erro_id && !validas.some((r) => r.nota_id === n.id && r.ref_id === n.erro_id)) aceitas.add(n.erro_id);
  }
  return selecionar(pedido, pedido.erros, aceitas, recusadas, (erro) => {
    if (pedido.disciplinaInteira && erro.discipline_id === pedido.disciplinaInteira) return true;
    return combina(pedido.escopo, erro.topic, erro.discipline_id);
  });
}

const MAX_VERSO = 1200;

/** Texto inicial do formulário de card. Ela edita antes de salvar. */
export function rascunhoDoCard(texto: string, conceito?: string | null): { frente: string; verso: string } {
  const linhas = texto
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .split('\n')
    .map((l) => l.trim());
  while (linhas.length && !linhas[0]) linhas.shift();
  const titulo = (linhas[0] ?? '').replace(/^#+\s*/, '');
  const resto = linhas.slice(1).join('\n').trim();
  const verso = resto || titulo;
  return {
    frente: conceito?.trim() || (resto ? titulo : ''),
    verso: verso.length > MAX_VERSO ? `${verso.slice(0, MAX_VERSO - 1)}…` : verso,
  };
}

/** Sub-baralho sugerido: o subtópico confirmado da anotação, senão o tópico. */
export function subBaralhoDaNota(nota: StudyNote, dicionario: Assunto[]): string {
  for (const tipo of ['subtopico', 'topico'] as const) {
    for (const v of nota.vinculos) {
      if (v.sugestao || v.tipo !== tipo) continue;
      const assunto = dicionario.find((a) => a.tipo === tipo && a.id === v.alvo_id);
      if (assunto) return assunto.nome;
    }
  }
  return '';
}
