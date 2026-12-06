// src/services/bancoQuestoesRemoto.ts
//
// Banco de questões CONSULTADO NO SERVIDOR (Fase 2).
//
// Antes, o app baixava o banco inteiro para o aparelho e filtrava no
// navegador. Agora o filtro, a paginação, a contagem e o sorteio acontecem
// no Postgres (funções criadas em supabase/migrations/20261206_banco_questoes_servidor.sql)
// e o app só recebe a página que vai mostrar.
//
// O banco local (RxDB) passa a guardar apenas as questões que a usuária USA:
// as de cadernos, as da prática e as que ela já respondeu. É isso que mantém
// cadernos e relatórios funcionando offline.

import { getDb } from '@/lib/db';
import { getSupabaseWithToken } from '@/lib/supabaseClient';
import type { QuestaoBanco } from '@/services/bancoQuestoesService';

// ============================================================
// TIPOS
// ============================================================
export interface FiltrosBanco {
  disciplina?: string;
  materia?: string;
  assunto?: string;
  banca?: string;
  ano?: string;
  tipo?: string;
  busca?: string;
  /** Questões a esconder (ex.: já feitas, ou já presentes no caderno). */
  excluirIds?: string[];
}

export interface FacetasBanco {
  total: number;
  hierarquia: { disciplina: string; materia: string; assunto: string; qtd: number }[];
  bancas: string[];
  anos: number[];
}

type Falha = { success: false; error: string };

function msgErro(e: any, padrao: string): string {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'Sem conexão com a internet. O Banco de Questões precisa de internet para ser consultado.';
  }
  return e?.message || padrao;
}

/** Converte os filtros do app nos parâmetros das funções SQL. */
function paramsFiltro(f: FiltrosBanco) {
  return {
    p_disciplina: f.disciplina || null,
    p_materia: f.materia || null,
    p_assunto: f.assunto || null,
    p_banca: f.banca || null,
    p_ano: f.ano || null,
    p_tipo: f.tipo || null,
    p_busca: f.busca?.trim() || null,
    p_excluir_ids: f.excluirIds && f.excluirIds.length > 0 ? f.excluirIds : null,
  };
}

// ============================================================
// LISTA PAGINADA
// ============================================================
export async function buscarPaginaBanco(
  filtros: FiltrosBanco,
  offset: number,
  limit: number,
  opcoes: { completo?: boolean } = {}
): Promise<{ success: true; rows: QuestaoBanco[]; total: number; totalBase: number } | Falha> {
  try {
    const supabase = await getSupabaseWithToken();
    const { data, error } = await supabase.rpc('banco_filtrar', {
      ...paramsFiltro(filtros),
      p_limit: limit,
      p_offset: offset,
      p_completo: !!opcoes.completo,
    });
    if (error) throw error;
    return {
      success: true,
      rows: (data?.rows || []) as QuestaoBanco[],
      total: Number(data?.total || 0),
      totalBase: Number(data?.total_base || 0),
    };
  } catch (e: any) {
    console.error('[bancoRemoto] Erro ao buscar página:', e);
    return { success: false, error: msgErro(e, 'Erro ao buscar questões.') };
  }
}

// ============================================================
// SÓ OS IDS (selecionar todas / sortear)
// ============================================================
export async function buscarIdsBanco(
  filtros: FiltrosBanco,
  opcoes: { max?: number; aleatorio?: boolean } = {}
): Promise<{ success: true; ids: string[] } | Falha> {
  try {
    const supabase = await getSupabaseWithToken();
    const { data, error } = await supabase.rpc('banco_ids', {
      ...paramsFiltro(filtros),
      p_limit: opcoes.max ?? 5000,
      p_aleatorio: !!opcoes.aleatorio,
    });
    if (error) throw error;
    return { success: true, ids: (data || []) as string[] };
  } catch (e: any) {
    console.error('[bancoRemoto] Erro ao buscar ids:', e);
    return { success: false, error: msgErro(e, 'Erro ao buscar questões.') };
  }
}

// ============================================================
// OPÇÕES DOS FILTROS (com cache de 10 min no aparelho)
// ============================================================
const FACETAS_KEY = 'revisaflash_banco_facetas_v1';
const FACETAS_TTL_MS = 10 * 60 * 1000;

export function invalidarFacetasBanco(): void {
  try { localStorage.removeItem(FACETAS_KEY); } catch { /* ignore */ }
}

export async function getFacetasBanco(
  opcoes: { forcar?: boolean } = {}
): Promise<{ success: true; data: FacetasBanco } | Falha> {
  try {
    if (!opcoes.forcar) {
      try {
        const bruto = localStorage.getItem(FACETAS_KEY);
        if (bruto) {
          const { at, data } = JSON.parse(bruto);
          if (Date.now() - at < FACETAS_TTL_MS && data) return { success: true, data };
        }
      } catch { /* cache corrompido: ignora e busca de novo */ }
    }

    const supabase = await getSupabaseWithToken();
    const { data, error } = await supabase.rpc('banco_facetas');
    if (error) throw error;

    const facetas: FacetasBanco = {
      total: Number(data?.total || 0),
      hierarquia: data?.hierarquia || [],
      bancas: data?.bancas || [],
      anos: data?.anos || [],
    };
    try { localStorage.setItem(FACETAS_KEY, JSON.stringify({ at: Date.now(), data: facetas })); } catch { /* ignore */ }
    return { success: true, data: facetas };
  } catch (e: any) {
    console.error('[bancoRemoto] Erro ao buscar opções de filtro:', e);
    // Offline? Usa o cache mesmo vencido, melhor que nada.
    try {
      const bruto = localStorage.getItem(FACETAS_KEY);
      if (bruto) {
        const { data } = JSON.parse(bruto);
        if (data) return { success: true, data };
      }
    } catch { /* ignore */ }
    return { success: false, error: msgErro(e, 'Erro ao carregar filtros.') };
  }
}

// ============================================================
// DEDUP DA IMPORTAÇÃO (no servidor, pelo índice de hash)
// ============================================================
export async function hashesExistentesNoServidor(
  hashes: string[]
): Promise<{ success: true; existentes: Set<string> } | Falha> {
  try {
    const supabase = await getSupabaseWithToken();
    const existentes = new Set<string>();
    const LOTE = 500;
    for (let i = 0; i < hashes.length; i += LOTE) {
      const { data, error } = await supabase.rpc('banco_hashes_existentes', { p_hashes: hashes.slice(i, i + LOTE) });
      if (error) throw error;
      for (const h of (data || []) as string[]) existentes.add(h);
    }
    return { success: true, existentes };
  } catch (e: any) {
    console.error('[bancoRemoto] Erro ao conferir hashes:', e);
    return { success: false, error: msgErro(e, 'Erro ao conferir duplicatas.') };
  }
}

// ============================================================
// CACHE LOCAL: guardar no aparelho só as questões que a usuária usa
// ============================================================
// Só estes campos existem no schema local (RxDB não aceita campos extras).
const COLUNAS_LOCAIS = [
  'id', 'user_id', 'banca', 'ano', 'concurso', 'cargo', 'disciplina', 'assunto', 'subassunto',
  'tipo_questao', 'enunciado', 'alternativas', 'gabarito_letra', 'gabarito_ce', 'comentario',
  'imagem_url', 'hash_dedup', 'url_origem', 'arquivo_origem', 'importado_em', 'created_at',
  'updated_at', 'isdeleted',
] as const;

function paraDocLocal(row: any): any {
  const doc: any = {};
  for (const c of COLUNAS_LOCAIS) {
    if (row[c] !== undefined) doc[c] = row[c];
  }
  if (doc.isdeleted == null) doc.isdeleted = false;
  return doc;
}

/** Grava no banco local as questões que ainda não estão lá. Devolve quantas entraram. */
export async function salvarQuestoesNoLocal(rows: any[]): Promise<number> {
  if (rows.length === 0) return 0;
  try {
    const db = await getDb();
    const ids = rows.map((r) => String(r.id));
    const locais: Map<string, any> = await db.banco_questoes.findByIds(ids).exec();
    const novas = rows.filter((r) => !locais.has(String(r.id))).map(paraDocLocal);

    let salvas = 0;
    const LOTE = 200;
    for (let i = 0; i < novas.length; i += LOTE) {
      const chunk = novas.slice(i, i + LOTE);
      try {
        const res = await db.banco_questoes.bulkInsert(chunk);
        salvas += chunk.length - (res.error?.length || 0);
      } catch (e) {
        console.warn('[bancoRemoto] Erro ao gravar lote no cache local:', e);
      }
    }
    return salvas;
  } catch (e) {
    console.warn('[bancoRemoto] Erro ao gravar questões no cache local:', e);
    return 0;
  }
}

/**
 * Garante que estas questões estejam no aparelho: as que faltam são buscadas
 * no servidor (em lotes) e guardadas. Se estiver offline, segue com o que já
 * existe localmente — nunca lança erro.
 */
export async function garantirQuestoesLocais(ids: string[]): Promise<{ baixadas: number; faltaram: number }> {
  const unicos = Array.from(new Set(ids.filter(Boolean).map(String)));
  if (unicos.length === 0) return { baixadas: 0, faltaram: 0 };

  try {
    const db = await getDb();
    const locais: Map<string, any> = await db.banco_questoes.findByIds(unicos).exec();
    const faltando = unicos.filter((id) => !locais.has(id));
    if (faltando.length === 0) return { baixadas: 0, faltaram: 0 };

    const supabase = await getSupabaseWithToken();
    let baixadas = 0;
    const LOTE = 300;
    for (let i = 0; i < faltando.length; i += LOTE) {
      const { data, error } = await supabase.rpc('banco_por_ids', { p_ids: faltando.slice(i, i + LOTE) });
      if (error) throw error;
      baixadas += await salvarQuestoesNoLocal((data || []) as any[]);
    }
    return { baixadas, faltaram: faltando.length - baixadas };
  } catch (e) {
    console.warn('[bancoRemoto] Não foi possível completar o cache local de questões:', e);
    return { baixadas: 0, faltaram: -1 };
  }
}

/** Questões (já no aparelho) por id. Completa o cache antes, se precisar. */
export async function getQuestoesLocaisPorIds(ids: string[]): Promise<QuestaoBanco[]> {
  await garantirQuestoesLocais(ids);
  const db = await getDb();
  const mapa: Map<string, any> = await db.banco_questoes.findByIds(Array.from(new Set(ids.map(String)))).exec();
  const lista: QuestaoBanco[] = [];
  for (const doc of mapa.values()) {
    if (!doc.get('isdeleted')) lista.push(doc.toJSON() as QuestaoBanco);
  }
  return lista;
}
