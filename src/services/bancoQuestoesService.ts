// src/services/bancoQuestoesService.ts
import { getDb } from '@/lib/db';
import { enqueueOperation, enqueueCreatesEmLote } from '@/services/queueService';
import { hashesExistentesNoServidor, invalidarFacetasBanco } from '@/services/bancoQuestoesRemoto';
import type { QuestaoParsed } from '@/services/pdfBancoParser';
import { normalizarBanca } from '@/utils/normalizarBanca';

export interface QuestaoBanco {
  id: string;
  user_id: string;
  banca: string;
  ano: number | null;
  concurso: string | null;
  cargo: string | null;
  disciplina: string;
  assunto: string | null;
  subassunto: string | null;
  tipo_questao: 'multipla_escolha' | 'certo_errado';
  enunciado: string;
  alternativas: { letra: string; texto: string; correta: boolean }[] | null;
  gabarito_letra: string | null;
  gabarito_ce: boolean | null;
  comentario: string | null;
  imagem_url: string | null;
  hash_dedup: string;
  url_origem: string | null;
  arquivo_origem: string | null;
  // Adicionados pelo getQuestoesDoCaderno (ordem do caderno)
  numero?: number;
  /** Alias para disciplina, usado no CadernoRevisao */
  area?: string;
  importado_em: string;
  created_at: string;
  updated_at: string;
  isdeleted: boolean;
}

export interface ResultadoImportacao {
  success: boolean;
  novas: number;
  jaExistentes: number;
  erros: number;
  idsInseridos: string[];
  error?: string;
}

function nowIso(): string {
  return new Date().toISOString();
}

export async function importarQuestoesNoBanco(
  questoes: QuestaoParsed[],
  userId: string
): Promise<ResultadoImportacao> {
  if (!userId) return { success: false, novas: 0, jaExistentes: 0, erros: 0, idsInseridos: [], error: 'Usuário não autenticado.' };
  if (questoes.length === 0) return { success: true, novas: 0, jaExistentes: 0, erros: 0, idsInseridos: [] };

  let jaExistentes = 0;
  const idsInseridos: string[] = [];

  try {
    const agora = nowIso();

    // 1) Duplicatas: conferidas NO SERVIDOR (pelo índice de hash), em lotes.
    //    O banco é global, então o hash vale para todas as usuárias.
    //    Importar exige internet — é o único jeito de saber o que já existe.
    const hashesLote = Array.from(new Set(questoes.map((q) => q.hash_dedup)));
    const conf = await hashesExistentesNoServidor(hashesLote);
    if (!conf.success) {
      return { success: false, novas: 0, jaExistentes: 0, erros: 0, idsInseridos: [], error: conf.error };
    }
    const hashesVistos = conf.existentes;

    // 2) Separa o que é novo (também descarta duplicatas dentro do próprio lote)
    const paraEnviar: QuestaoBanco[] = [];
    for (const q of questoes) {
      if (hashesVistos.has(q.hash_dedup)) {
        jaExistentes++;
        continue;
      }
      hashesVistos.add(q.hash_dedup);
      paraEnviar.push({
        id: crypto.randomUUID(),
        user_id: userId,
        banca: normalizarBanca(q.banca),
        ano: q.ano,
        concurso: q.concurso,
        cargo: q.cargo,
        disciplina: q.disciplina,
        assunto: q.assunto,
        subassunto: q.subassunto,
        tipo_questao: q.tipo_questao,
        enunciado: q.enunciado,
        alternativas: q.alternativas,
        gabarito_letra: q.gabarito_letra,
        gabarito_ce: q.gabarito_ce,
        comentario: q.comentario,
        imagem_url: q.imagem_url,
        hash_dedup: q.hash_dedup,
        url_origem: q.url_origem,
        arquivo_origem: q.arquivo_origem,
        importado_em: agora,
        created_at: agora,
        updated_at: agora,
        isdeleted: false,
      });
    }

    // 3) Envia à nuvem em lotes. Não guarda cópia local: o banco agora é
    //    consultado no servidor, e a questão vai para o aparelho só quando for
    //    usada (caderno, prática). O que falhar vai para a fila de sync, que
    //    guarda o conteúdo e tenta de novo depois.
    const falhas: QuestaoBanco[] = [];
    if (paraEnviar.length > 0) {
      try {
        const { getSupabaseWithToken } = await import('@/lib/supabaseClient');
        const supabaseClient = await getSupabaseWithToken();

        const LOTE_NUVEM = 200;
        for (let i = 0; i < paraEnviar.length; i += LOTE_NUVEM) {
          const chunk = paraEnviar.slice(i, i + LOTE_NUVEM);
          const { error: upsertError } = await supabaseClient
            .from('banco_questoes')
            .upsert(chunk, { onConflict: 'id' });

          if (upsertError) {
            console.error(`[bancoQuestoes] Erro no envio do lote ${Math.floor(i / LOTE_NUVEM) + 1}:`, upsertError);
            falhas.push(...chunk);
          } else {
            for (const q of chunk) idsInseridos.push(q.id);
          }
        }
      } catch (pushErr) {
        console.error('[bancoQuestoes] Erro no envio da importação; enviando o restante para a fila:', pushErr);
        const enviados = new Set(idsInseridos);
        falhas.length = 0;
        falhas.push(...paraEnviar.filter((q) => !enviados.has(q.id)));
      }

      await enqueueCreatesEmLote('banco_questoes', falhas);
      invalidarFacetasBanco(); // contagens e filtros mudaram
    }

    // As enfileiradas também contam como importadas: a fila garante o envio.
    const enfileiradas = falhas.map((q) => q.id);
    return {
      success: true,
      novas: idsInseridos.length + enfileiradas.length,
      jaExistentes,
      erros: 0,
      idsInseridos: [...idsInseridos, ...enfileiradas],
    };
  } catch (e: any) {
    console.error('[bancoQuestoes] Erro ao importar lote:', e);
    return { success: false, novas: idsInseridos.length, jaExistentes, erros: 0, idsInseridos, error: e?.message || 'Erro ao importar.' };
  }
}

export async function getQuestoesDoBanco(
  userId: string,
  filtros?: {
    banca?: string;
    disciplina?: string;
    ano?: number;
    tipo_questao?: 'multipla_escolha' | 'certo_errado';
    busca?: string;
  }
): Promise<{ success: boolean; data?: QuestaoBanco[]; error?: string }> {
  try {
    const db = await getDb();
    const docs = await db.banco_questoes.find({ selector: { isdeleted: false } }).exec();
    let data: QuestaoBanco[] = docs.map((d: any) => d.toJSON() as QuestaoBanco);

    if (filtros?.banca) data = data.filter((q) => q.banca === filtros.banca);
    if (filtros?.disciplina) data = data.filter((q) => q.disciplina === filtros.disciplina);
    if (filtros?.ano) data = data.filter((q) => q.ano === filtros.ano);
    if (filtros?.tipo_questao) data = data.filter((q) => q.tipo_questao === filtros.tipo_questao);
    if (filtros?.busca && filtros.busca.trim()) {
      const termo = filtros.busca.toLowerCase().trim();
      data = data.filter((q) => q.enunciado.toLowerCase().includes(termo) || (q.assunto || '').toLowerCase().includes(termo) || (q.cargo || '').toLowerCase().includes(termo));
    }

    data.sort((a, b) => (b.importado_em || '').localeCompare(a.importado_em || ''));
    return { success: true, data };
  } catch (e: any) {
    console.error('[bancoQuestoes] Erro ao listar:', e);
    return { success: false, error: e?.message || 'Erro ao listar.' };
  }
}

export type EstatisticasBanco = {
  total: number;
  porBanca: Record<string, number>;
  porDisciplina: Record<string, number>;
  porAno: Record<number, number>;
  porTipo: Record<string, number>;
};

/** Calcula as estatísticas a partir de uma lista JÁ carregada (sem ler o banco de novo). */
export function calcularEstatisticasDeLista(lista: QuestaoBanco[]): EstatisticasBanco {
  const porBanca: Record<string, number> = {};
  const porDisciplina: Record<string, number> = {};
  const porAno: Record<number, number> = {};
  const porTipo: Record<string, number> = {};
  for (const q of lista) {
    porBanca[q.banca] = (porBanca[q.banca] || 0) + 1;
    porDisciplina[q.disciplina] = (porDisciplina[q.disciplina] || 0) + 1;
    if (q.ano) porAno[q.ano] = (porAno[q.ano] || 0) + 1;
    porTipo[q.tipo_questao] = (porTipo[q.tipo_questao] || 0) + 1;
  }
  return { total: lista.length, porBanca, porDisciplina, porAno, porTipo };
}

export async function getEstatisticasBanco(
  userId: string
): Promise<{
  success: boolean;
  data?: { total: number; porBanca: Record<string, number>; porDisciplina: Record<string, number>; porAno: Record<number, number>; porTipo: Record<string, number> };
  error?: string;
}> {
  try {
    const db = await getDb();
    const docs = await db.banco_questoes.find({ selector: { isdeleted: false } }).exec();
    const porBanca: Record<string, number> = {};
    const porDisciplina: Record<string, number> = {};
    const porAno: Record<number, number> = {};
    const porTipo: Record<string, number> = {};

    for (const d of docs) {
      const q: any = d.toJSON();
      porBanca[q.banca] = (porBanca[q.banca] || 0) + 1;
      porDisciplina[q.disciplina] = (porDisciplina[q.disciplina] || 0) + 1;
      if (q.ano) porAno[q.ano] = (porAno[q.ano] || 0) + 1;
      porTipo[q.tipo_questao] = (porTipo[q.tipo_questao] || 0) + 1;
    }
    return { success: true, data: { total: docs.length, porBanca, porDisciplina, porAno, porTipo } };
  } catch (e: any) {
    console.error('[bancoQuestoes] Erro ao calcular estatísticas:', e);
    return { success: false, error: e?.message || 'Erro ao calcular estatísticas.' };
  }
}

export async function excluirQuestaoDoBanco(questaoId: string, userId: string): Promise<{ success: boolean; error?: string }> {
  if (!userId) return { success: false, error: 'Usuário não autenticado.' };
  try {
    const db = await getDb();
    const doc = await db.banco_questoes.findOne({ selector: { id: questaoId } }).exec();
    if (!doc || doc.get('user_id') !== userId) return { success: false, error: 'Você só pode excluir questões que você mesmo criou.' };

    const agora = nowIso();
    await doc.patch({ isdeleted: true, updated_at: agora });
    await enqueueOperation('update', 'banco_questoes', { id: questaoId, isdeleted: true, updated_at: agora });
    return { success: true };
  } catch (e: any) {
    console.error('[bancoQuestoes] Erro ao excluir:', e);
    return { success: false, error: e?.message || 'Erro ao excluir.' };
  }
}

export async function salvarTentativaAvulsa(
  userId: string,
  questaoId: string,
  resposta: string | null,
  acertou: boolean,
  tempoSegundos: number
): Promise<{ success: boolean; error?: string }> {
  try {
    const db = await getDb();
    const agora = nowIso();
    const tentativa = {
      id: crypto.randomUUID(),
      user_id: userId,
      questao_banco_id: questaoId,
      resposta,
      acertou,
      tempo_segundos: tempoSegundos,
      contexto: 'avulso',
      caderno_resultado_id: null,
      created_at: agora,
      updated_at: agora,
      isdeleted: false,
    };
    await db.banco_tentativas.insert(tentativa);
    await enqueueOperation('create', 'banco_tentativas', tentativa);
    return { success: true };
  } catch (e: any) {
    console.error('[bancoQuestoes] Erro ao salvar tentativa avulsa:', e);
    return { success: false, error: e?.message || 'Erro ao salvar tentativa.' };
  }
}

export async function limparDuplicatasLocais(userId: string): Promise<void> {
  try {
    const db = await getDb();
    const docs = await db.banco_questoes.find({ selector: { isdeleted: false } }).exec();

    const vistos = new Set<string>();
    for (const doc of docs) {
      const hash = doc.get('hash_dedup');
      if (vistos.has(hash)) {
        if (doc.get('user_id') === userId) {
          const agora = nowIso();
          await doc.patch({ isdeleted: true, updated_at: agora });
          await enqueueOperation('update', 'banco_questoes', { id: doc.get('id'), isdeleted: true, updated_at: agora });
        }
      } else {
        vistos.add(hash);
      }
    }
  } catch (e) {
    console.error('[bancoQuestoes] Erro ao limpar duplicatas:', e);
  }
}

/**
 * Retorna o Set com IDs de questões que o usuário já tentou (tem registro em banco_tentativas).
 * Usado pelo filtro "Ocultar questões já feitas" no BancoQuestoesTab.
 * Busca apenas questões não deletadas (isdeleted: false).
 */
export async function getQuestaoIdsFeitas(userId: string): Promise<{ success: boolean; data?: Set<string>; error?: string }> {
  if (!userId) return { success: false, error: 'Usuário não autenticado.' };
  try {
    const db = await getDb();
    const docs = await db.banco_tentativas.find({ selector: { user_id: userId, isdeleted: false } }).exec();
    const ids = new Set<string>();
    for (const doc of docs) {
      const questaoId = doc.get('questao_banco_id');
      if (questaoId) ids.add(questaoId);
    }
    return { success: true, data: ids };
  } catch (e: any) {
    console.error('[bancoQuestoes] Erro ao buscar IDs de questões feitas:', e);
    return { success: false, error: e?.message || 'Erro ao buscar questões feitas.' };
  }
}

// ============================================================
// COMENTÁRIO SOB DEMANDA (v16)
// ============================================================
// O pull em lote NÃO traz comentário (campo grande). Quando o
// usuário abre uma questão sem comentário local, buscamos SÓ
// aquela coluna no Supabase. Fica salva localmente e nunca
// mais é buscada neste dispositivo.
export async function buscarComentarioSobDemanda(
  questaoId: string
): Promise<{ success: boolean; comentario: string | null; error?: string }> {
  if (!questaoId) return { success: false, comentario: null, error: 'ID vazio' };

  try {
    const db = await getDb();
    const doc = await db.banco_questoes.findOne({ selector: { id: questaoId } }).exec();

    if (!doc) {
      return { success: false, comentario: null, error: 'Questão não encontrada localmente' };
    }

    // 1) Já tem local? Retorna direto (caminho rápido, sem rede)
    const comentarioLocal = doc.get('comentario');
    if (comentarioLocal && typeof comentarioLocal === 'string' && comentarioLocal.trim()) {
      return { success: true, comentario: comentarioLocal };
    }

    // 2) Não tem local → busca SÓ o comentário no Supabase
    console.log(`📥 Buscando comentário sob demanda: ${questaoId}`);
    const { getSupabaseWithToken } = await import('@/lib/supabaseClient');
    const supabaseClient = await getSupabaseWithToken();

    const { data, error } = await supabaseClient
      .from('banco_questoes')
      .select('comentario')
      .eq('id', questaoId)
      .maybeSingle();

    if (error) {
      console.error('❌ Erro ao buscar comentário:', error);
      return { success: false, comentario: null, error: error.message };
    }

    const comentarioRemoto = data?.comentario ?? null;
    if (!comentarioRemoto) {
      return { success: true, comentario: null };
    }

    // 3) Salva local (sem enqueueOperation — já existe na nuvem, é só cache)
    try {
      await doc.patch({ comentario: comentarioRemoto });
    } catch (patchErr) {
      console.warn('⚠️ Falha ao salvar comentário localmente:', patchErr);
    }

    return { success: true, comentario: comentarioRemoto };
  } catch (e: any) {
    console.error('❌ Falha no buscarComentarioSobDemanda:', e);
    return { success: false, comentario: null, error: e?.message || 'Erro inesperado' };
  }
}