// src/services/questaoComentariosService.ts
//
// Comentários das questões, COMPARTILHADOS entre todas as usuárias.
// Tabela: public.questao_comentarios (supabase/migrations/20261217_questao_comentarios.sql).
//
// Precisa de internet: os comentários vivem só no servidor (não são guardados no aparelho).

import { getSupabaseWithToken } from '@/lib/supabaseClient';

export interface ComentarioQuestao {
  id: string;
  questao_chave: string;
  user_id: string;
  autor_nome: string | null;
  texto: string;
  created_at: string;
  updated_at: string;
}

export type ResultadoComentarios<T> = { success: true; data: T } | { success: false; error: string };

export const LIMITE_TEXTO = 2000;
const COLUNAS = 'id, questao_chave, user_id, autor_nome, texto, created_at, updated_at';

/* ------------------------------------------------------------
 * Chave da questão (igual para todas as usuárias)
 * ------------------------------------------------------------ */

// Hash simples de 53 bits (cyrb53). Não é segurança, só um "carimbo" curto do texto.
function carimbo(s: string, seed = 0): number {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

// Tira acento, caixa, tags e pontuação: pequenas diferenças de formatação não mudam o carimbo
function normalizar(s: string | null | undefined): string {
  return (s ?? '')
    .replace(/\[IMAGEM:[^\]]*\]/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

/**
 * Chave da questão para os comentários.
 *  - Questão do Banco (tem id): "banco:<id>", que continua valendo mesmo se o texto for editado.
 *  - Questão de lista ou simulado (sem id do banco): "txt:<carimbo>" do enunciado + alternativas.
 * Devolve null se não der para identificar a questão.
 */
export function chaveDaQuestao(dados: {
  questaoId?: string | null;
  enunciado?: string | null;
  alternativas?: { letra: string; texto: string }[] | null;
}): string | null {
  if (dados.questaoId) return `banco:${dados.questaoId}`;
  const alts = (dados.alternativas ?? []).map((a) => `${a.letra}${normalizar(a.texto)}`).join('|');
  const base = `${normalizar(dados.enunciado)}|${alts}`;
  if (base.length < 12) return null; // texto curto demais: arriscado misturar com outras questões
  return `txt:${carimbo(base).toString(36)}${carimbo(base, 7).toString(36)}`;
}

/* ------------------------------------------------------------
 * Erros em português
 * ------------------------------------------------------------ */
function msgErro(e: any, padrao: string): string {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'Sem internet. Os comentários precisam de conexão.';
  }
  const codigo = String(e?.code ?? '');
  const texto = String(e?.message ?? '');
  // tabela ainda não criada no Supabase
  if (codigo === '42P01' || codigo === 'PGRST205' || /questao_comentarios/i.test(texto) && /not exist|schema cache|find the table/i.test(texto)) {
    return 'Os comentários ainda não foram ativados no servidor (falta rodar o SQL 20261217_questao_comentarios).';
  }
  if (codigo === '42501' || /row-level security/i.test(texto)) {
    return 'Sem permissão para essa ação.';
  }
  return texto || padrao;
}

/* ------------------------------------------------------------
 * Cache por chave (só nesta aba): evita buscar de novo ao voltar numa questão
 * ------------------------------------------------------------ */
const cache = new Map<string, ComentarioQuestao[]>();
export const comentariosEmCache = (chave: string) => cache.get(chave);

/* ------------------------------------------------------------
 * Leitura e escrita
 * ------------------------------------------------------------ */
export async function listarComentarios(chave: string): Promise<ResultadoComentarios<ComentarioQuestao[]>> {
  try {
    const supabase = await getSupabaseWithToken();
    const { data, error } = await supabase
      .from('questao_comentarios')
      .select(COLUNAS)
      .eq('questao_chave', chave)
      .eq('isdeleted', false)
      .order('created_at', { ascending: true })
      .limit(200);
    if (error) return { success: false, error: msgErro(error, 'Não foi possível carregar os comentários.') };
    const lista = (data ?? []) as ComentarioQuestao[];
    cache.set(chave, lista);
    return { success: true, data: lista };
  } catch (e: any) {
    return { success: false, error: msgErro(e, 'Não foi possível carregar os comentários.') };
  }
}

let nomeEmCache: { userId: string; nome: string } | null = null;

async function nomeDoAutor(supabase: any, userId: string, nomeLocal: string | null): Promise<string> {
  if (nomeEmCache?.userId === userId) return nomeEmCache.nome;
  let nome = '';
  try {
    const { data } = await supabase.from('profiles').select('name').eq('id', userId).maybeSingle();
    nome = (data?.name ?? '').trim();
  } catch {
    /* usa o nome que veio do login */
  }
  nome = nome || (nomeLocal ?? '').trim() || 'Colega';
  nomeEmCache = { userId, nome };
  return nome;
}

export async function publicarComentario(args: {
  chave: string;
  texto: string;
  userId: string;
  nomeLocal?: string | null;
}): Promise<ResultadoComentarios<ComentarioQuestao>> {
  const texto = args.texto.trim();
  if (!texto) return { success: false, error: 'Escreva alguma coisa antes de publicar.' };
  if (texto.length > LIMITE_TEXTO) return { success: false, error: `O comentário passou de ${LIMITE_TEXTO} caracteres.` };
  try {
    const supabase = await getSupabaseWithToken();
    const autor = await nomeDoAutor(supabase, args.userId, args.nomeLocal ?? null);
    const { data, error } = await supabase
      .from('questao_comentarios')
      .insert({ questao_chave: args.chave, user_id: args.userId, autor_nome: autor, texto })
      .select(COLUNAS)
      .single();
    if (error) return { success: false, error: msgErro(error, 'Não foi possível publicar o comentário.') };
    cache.delete(args.chave);
    return { success: true, data: data as ComentarioQuestao };
  } catch (e: any) {
    return { success: false, error: msgErro(e, 'Não foi possível publicar o comentário.') };
  }
}

export async function editarComentario(
  id: string,
  chave: string,
  texto: string
): Promise<ResultadoComentarios<ComentarioQuestao>> {
  const limpo = texto.trim();
  if (!limpo) return { success: false, error: 'O comentário não pode ficar vazio.' };
  if (limpo.length > LIMITE_TEXTO) return { success: false, error: `O comentário passou de ${LIMITE_TEXTO} caracteres.` };
  try {
    const supabase = await getSupabaseWithToken();
    const { data, error } = await supabase
      .from('questao_comentarios')
      .update({ texto: limpo, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select(COLUNAS)
      .single();
    if (error) return { success: false, error: msgErro(error, 'Não foi possível salvar a edição.') };
    cache.delete(chave);
    return { success: true, data: data as ComentarioQuestao };
  } catch (e: any) {
    return { success: false, error: msgErro(e, 'Não foi possível salvar a edição.') };
  }
}

export async function excluirComentario(id: string, chave: string): Promise<ResultadoComentarios<true>> {
  try {
    const supabase = await getSupabaseWithToken();
    const { error } = await supabase
      .from('questao_comentarios')
      .update({ isdeleted: true, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) return { success: false, error: msgErro(error, 'Não foi possível apagar o comentário.') };
    cache.delete(chave);
    return { success: true, data: true };
  } catch (e: any) {
    return { success: false, error: msgErro(e, 'Não foi possível apagar o comentário.') };
  }
}
