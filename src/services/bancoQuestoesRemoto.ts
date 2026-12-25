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
import type { QuestaoComparavel } from '@/utils/questaoParecida';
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
// FILTRO COM VÁRIAS ESCOLHAS (funções _v2)
// Criadas em supabase/migrations/20261208_banco_multi_filtro.sql
// ============================================================
/** Tópico marcado na árvore. Sem assunto = disciplina inteira; sem subassunto = assunto inteiro. */
export interface CaminhoTopico {
  disciplina: string;
  assunto?: string | null;
  subassunto?: string | null;
}

/** Lista vazia ou ausente = sem filtro naquele campo. */
export interface FiltrosBancoV2 {
  caminhos?: CaminhoTopico[];
  disciplinas?: string[];
  assuntos?: string[];
  subassuntos?: string[];
  bancas?: string[];
  anos?: string[];
  tipo?: string;
  busca?: string;
  excluirIds?: string[];
}

export interface ContagemBanco {
  total: number;
  /** Total sem a exclusão (totalBase - total = ocultas). */
  totalBase: number;
  porBanca: { banca: string; qtd: number }[];
  porAno: { ano: number; qtd: number }[];
}

// Os nomes vão exatamente como vieram do banco (sem trim): alguns têm espaço no fim.
function paramsFiltroV2(f: FiltrosBancoV2) {
  const lista = <T>(v?: T[]) => (v && v.length > 0 ? v : null);
  return {
    p_caminhos: lista(f.caminhos),
    p_disciplinas: lista(f.disciplinas),
    p_assuntos: lista(f.assuntos),
    p_subassuntos: lista(f.subassuntos),
    p_bancas: lista(f.bancas),
    p_anos: lista(f.anos),
    p_tipo: f.tipo || null,
    p_busca: f.busca?.trim() || null,
    p_excluir_ids: lista(f.excluirIds),
  };
}

export async function buscarPaginaBancoV2(
  filtros: FiltrosBancoV2,
  offset: number,
  limit: number,
  opcoes: { completo?: boolean } = {},
): Promise<{ success: true; rows: QuestaoBanco[]; total: number; totalBase: number } | Falha> {
  try {
    const supabase = await getSupabaseWithToken();
    const { data, error } = await supabase.rpc("banco_filtrar_v2", {
      ...paramsFiltroV2(filtros),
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
  } catch (e) {
    console.error("[bancoRemoto] Erro ao buscar página (v2):", e);
    return { success: false, error: msgErro(e, "Erro ao buscar questões.") };
  }
}

export async function buscarContagemBanco(
  filtros: FiltrosBancoV2,
): Promise<{ success: true; data: ContagemBanco } | Falha> {
  try {
    const supabase = await getSupabaseWithToken();
    const { data, error } = await supabase.rpc("banco_contar_v2", paramsFiltroV2(filtros));
    if (error) throw error;
    return {
      success: true,
      data: {
        total: Number(data?.total || 0),
        totalBase: Number(data?.total_base || 0),
        porBanca: data?.por_banca || [],
        porAno: data?.por_ano || [],
      },
    };
  } catch (e) {
    console.error("[bancoRemoto] Erro ao contar questões:", e);
    return { success: false, error: msgErro(e, "Erro ao contar questões.") };
  }
}

export async function buscarIdsBancoV2(
  filtros: FiltrosBancoV2,
  opcoes: { max?: number; aleatorio?: boolean } = {},
): Promise<{ success: true; ids: string[] } | Falha> {
  try {
    const supabase = await getSupabaseWithToken();
    const { data, error } = await supabase.rpc("banco_ids_v2", {
      ...paramsFiltroV2(filtros),
      p_limit: opcoes.max ?? 5000,
      p_aleatorio: !!opcoes.aleatorio,
    });
    if (error) throw error;
    return { success: true, ids: (data || []) as string[] };
  } catch (e) {
    console.error("[bancoRemoto] Erro ao buscar ids (v2):", e);
    return { success: false, error: msgErro(e, "Erro ao buscar questões.") };
  }
}

/** Sorteia N questões entre as que passam no filtro (Praticar / Gerar caderno). */
export function buscarIdsSorteadosBanco(filtros: FiltrosBancoV2, quantidade: number) {
  return buscarIdsBancoV2(filtros, { max: quantidade, aleatorio: true });
}

/**
 * Busca no servidor as questões COMPLETAS (com alternativas) destes ids, na
 * mesma ordem em que os ids foram pedidos. Mesmo formato que a prática usa
 * hoje (banco_por_ids devolve igual a banco_filtrar com p_completo = true).
 */
export async function buscarQuestoesCompletasPorIds(
  ids: string[],
): Promise<{ success: true; rows: QuestaoBanco[] } | Falha> {
  try {
    const supabase = await getSupabaseWithToken();
    const porId = new Map<string, QuestaoBanco>();
    const LOTE = 300;
    for (let i = 0; i < ids.length; i += LOTE) {
      const { data, error } = await supabase.rpc("banco_por_ids", { p_ids: ids.slice(i, i + LOTE) });
      if (error) throw error;
      for (const row of (data || []) as QuestaoBanco[]) porId.set(String(row.id), row);
    }
    const rows = ids.map((id) => porId.get(String(id))).filter((q): q is QuestaoBanco => !!q);
    return { success: true, rows };
  } catch (e) {
    console.error("[bancoRemoto] Erro ao buscar questões por ids:", e);
    return { success: false, error: msgErro(e, "Erro ao buscar questões.") };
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

/**
 * Questões já salvas que podem ser iguais às de um arquivo (mesma disciplina e
 * anos), para comparar pelo conteúdo. Ver utils/questaoParecida.
 */
export async function questoesParaComparar(
  disciplinas: string[],
  anos: (number | null)[]
): Promise<{ success: true; rows: QuestaoComparavel[] } | Falha> {
  try {
    const supabase = await getSupabaseWithToken();
    const rows: QuestaoComparavel[] = [];
    const LOTE = 500;
    const portugues = disciplinas.every((d) => /portugu/i.test(d));
    for (let de = 0; ; de += LOTE) {
      let consulta = supabase
        .from('banco_questoes')
        .select('ano, tipo_questao, enunciado, alternativas')
        .eq('isdeleted', false);
      consulta = portugues ? consulta.ilike('disciplina', '%portugu%') : consulta.in('disciplina', disciplinas);
      if (anos.every((a) => a)) consulta = consulta.or(`ano.is.null,ano.in.(${[...new Set(anos)].join(',')})`);
      const { data, error } = await consulta.order('id').range(de, de + LOTE - 1);
      if (error) throw error;
      rows.push(...((data || []) as QuestaoComparavel[]));
      if (!data || data.length < LOTE) break;
    }
    return { success: true, rows };
  } catch (e: any) {
    console.error('[bancoRemoto] Erro ao buscar questões para comparar:', e);
    return { success: false, error: msgErro(e, 'Erro ao conferir questões repetidas.') };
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

  // Uma única vez por aparelho: troca os nomes antigos de disciplina/assunto
  // guardados aqui pelos nomes novos do servidor (nunca lança erro).
  await atualizarNomesLocais();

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

// ============================================================
// Atualização dos nomes guardados no aparelho (dez/2026)
//
// Em 08/12/2026 o servidor padronizou disciplina/assunto/subassunto
// (ex.: "Direito Sanitário e Saúde" virou "SUS"). As questões que já estavam
// guardadas no aparelho continuam com o nome antigo, e o app nunca regrava
// questões que já existem localmente. Esta função corrige só esses 3 campos,
// uma vez por aparelho, sem apagar nada e sem mudar a versão do banco local.
// Se estiver offline ou der erro, não marca como feito e tenta de novo depois.
// Para repetir no futuro depois de outra padronização, troque o "v1" abaixo.
// ============================================================
const NOMES_LOCAIS_KEY = 'banco_nomes_locais_atualizados_v1';
let nomesLocaisEmAndamento: Promise<void> | null = null;

export function atualizarNomesLocais(): Promise<void> {
  try {
    if (localStorage.getItem(NOMES_LOCAIS_KEY)) return Promise.resolve();
  } catch { /* ignore */ }

  if (!nomesLocaisEmAndamento) {
    invalidarFacetasBanco(); // as opções do filtro guardadas no aparelho podem ter nomes antigos
    nomesLocaisEmAndamento = (async () => {
      try {
        const db = await getDb();
        const docs: any[] = await db.banco_questoes.find().exec();
        if (docs.length > 0) {
          const supabase = await getSupabaseWithToken();
          const LOTE = 150;
          for (let i = 0; i < docs.length; i += LOTE) {
            const grupo = docs.slice(i, i + LOTE);
            const { data, error } = await supabase
              .from('banco_questoes')
              .select('id, disciplina, assunto, subassunto')
              .in('id', grupo.map((d) => String(d.get('id'))));
            if (error) throw error;
            const porId = new Map<string, any>((data || []).map((r: any): [string, any] => [String(r.id), r]));
            for (const doc of grupo) {
              const novo = porId.get(String(doc.get('id')));
              if (!novo) continue; // não achou no servidor: mantém como está
              const mudou =
                doc.get('disciplina') !== novo.disciplina ||
                (doc.get('assunto') ?? null) !== (novo.assunto ?? null) ||
                (doc.get('subassunto') ?? null) !== (novo.subassunto ?? null);
              if (mudou) {
                await doc.patch({
                  disciplina: novo.disciplina,
                  assunto: novo.assunto ?? null,
                  subassunto: novo.subassunto ?? null,
                });
              }
            }
          }
        }
        try { localStorage.setItem(NOMES_LOCAIS_KEY, String(Date.now())); } catch { /* ignore */ }
      } catch (e) {
        console.warn('[bancoRemoto] Não foi possível atualizar os nomes locais agora (tenta de novo depois):', e);
      } finally {
        nomesLocaisEmAndamento = null;
      }
    })();
  }
  return nomesLocaisEmAndamento;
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
