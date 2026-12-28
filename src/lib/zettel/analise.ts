// Regras de leitura das análises e ligações. Funções puras (menos o hash).
import type { ConceitoNota, EstadoLink, RegistroLink, TipoRelacao } from './tipos';

export interface AnaliseSalva {
  id: string;
  user_id: string;
  nota_id: string;
  hash_texto: string;
  conceitos: ConceitoNota[];
  versao: number;
  created_at: string;
  updated_at: string;
  is_deleted: boolean;
}

export interface LinkSalvo {
  id: string;
  user_id: string;
  nota_a: string;
  nota_b: string;
  conceito: string;
  tipo: string;
  registro: RegistroLink;
  estado: EstadoLink;
  confianca?: number;
  justificativa?: string | null;
  hash_a?: string | null;
  hash_b?: string | null;
  created_at: string;
  updated_at: string;
  is_deleted: boolean;
}

export const CONFIANCA_MINIMA = 0.6;
export const CONCEITO_RECUSADO = 'conceito_recusado';
/** Decisão "Não é repetida": vale só para a repetição, não esconde outras ligações do par. */
export const NAO_REPETIDA = 'nao_repetida';

export function marcadasComoNaoRepetidas(notaId: string, links: LinkSalvo[]): Set<string> {
  return new Set(
    links
      .filter((l) => !l.is_deleted && l.tipo === NAO_REPETIDA && (l.nota_a === notaId || l.nota_b === notaId))
      .map((l) => (l.nota_a === notaId ? l.nota_b : l.nota_a)),
  );
}

const COM_DIRECAO = new Set<string>(['complementa', 'exemplo_de', 'parte_de', 'causa_de']);

/** [lido de nota_a, lido de nota_b] */
const ROTULOS: Record<TipoRelacao, [string, string]> = {
  mesmo_conceito: ['Mesmo conceito', 'Mesmo conceito'],
  complementa: ['Complementa', 'É complementada por'],
  exemplo_de: ['Exemplo de', 'Tem como exemplo'],
  parte_de: ['Parte de', 'Contém'],
  causa_de: ['Causa', 'É causada por'],
  contraste: ['Compare com', 'Compare com'],
  possivel_contradicao: ['Parecem se contradizer: confira', 'Parecem se contradizer: confira'],
  possivel_duplicata: ['Parecem repetidas', 'Parecem repetidas'],
};

export async function sha256(texto: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const idAnalise = (userId: string, notaId: string) => sha256(`analise|${userId}|${notaId}`);

export function idLink(
  userId: string,
  notaA: string,
  notaB: string,
  registro: RegistroLink,
  tipo: string,
  conceito = '',
): Promise<string> {
  const par = COM_DIRECAO.has(tipo) ? [notaA, notaB] : [notaA, notaB].sort();
  return sha256(`link|${userId}|${par.join('|')}|${registro}|${conceito}`);
}

export interface LigacaoVisivel {
  outraId: string;
  tipo: TipoRelacao;
  rotulo: string;
  aceita: boolean;
  justificativa: string;
  textoMudou: boolean;
  link: LinkSalvo;
}

/**
 * O que aparece na ficha `notaId`. Só entram fichas presentes em `hashes` (vivas).
 * A decisão da usuária vale para o par inteiro e sempre vence a sugestão.
 */
export function ligacoesVisiveis(notaId: string, links: LinkSalvo[], hashes: Map<string, string>): LigacaoVisivel[] {
  if (!hashes.has(notaId)) return [];
  const porPar = new Map<string, LinkSalvo[]>();
  const naoRepetidas = marcadasComoNaoRepetidas(notaId, links);
  for (const l of links) {
    if (l.is_deleted || l.tipo === CONCEITO_RECUSADO || l.tipo === NAO_REPETIDA) continue;
    const outra = l.nota_a === notaId ? l.nota_b : l.nota_b === notaId ? l.nota_a : null;
    if (!outra || outra === notaId || !hashes.has(outra)) continue;
    if (l.tipo === 'possivel_duplicata' && naoRepetidas.has(outra)) continue;
    porPar.set(outra, [...(porPar.get(outra) ?? []), l]);
  }

  const atual = (l: LinkSalvo) => l.hash_a === hashes.get(l.nota_a) && l.hash_b === hashes.get(l.nota_b);
  const saida: LigacaoVisivel[] = [];
  for (const [outraId, linhas] of porPar) {
    const decisao = linhas
      .filter((l) => l.registro === 'decisao')
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
    if (decisao?.estado === 'recusada') continue;
    const escolhida =
      decisao ??
      linhas
        .filter((l) => atual(l) && (l.confianca ?? 0) >= CONFIANCA_MINIMA)
        .sort((a, b) => (b.confianca ?? 0) - (a.confianca ?? 0))[0];
    if (!escolhida) continue;
    const rotulos = ROTULOS[escolhida.tipo as TipoRelacao];
    if (!rotulos) continue;
    saida.push({
      outraId,
      tipo: escolhida.tipo as TipoRelacao,
      rotulo: rotulos[escolhida.nota_a === notaId ? 0 : 1],
      aceita: escolhida.registro === 'decisao',
      justificativa: escolhida.justificativa ?? '',
      textoMudou: escolhida.registro === 'decisao' && !atual(escolhida),
      link: escolhida,
    });
  }
  return saida.sort((a, b) => Number(b.aceita) - Number(a.aceita) || a.outraId.localeCompare(b.outraId));
}

export function conceitosRecusados(notaId: string, links: LinkSalvo[]): Set<string> {
  return new Set(
    links.filter((l) => !l.is_deleted && l.tipo === CONCEITO_RECUSADO && l.nota_a === notaId).map((l) => l.conceito),
  );
}

/** Conceitos válidos da ficha: análise do texto atual, sem os recusados. */
export function conceitosDaFicha(
  notaId: string,
  analises: AnaliseSalva[],
  links: LinkSalvo[],
  hashes: Map<string, string>,
): ConceitoNota[] {
  const analise = analises.find((a) => a.nota_id === notaId && !a.is_deleted);
  if (!analise || analise.hash_texto !== hashes.get(notaId)) return [];
  const recusados = conceitosRecusados(notaId, links);
  return (analise.conceitos ?? []).filter((c) => !recusados.has(c.chave));
}
