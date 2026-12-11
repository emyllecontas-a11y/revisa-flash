// src/services/simuladoService.ts

import { supabase, getSupabaseWithToken } from '@/lib/supabaseClient';
import { getDb } from '@/lib/db';
import { enqueueOperation } from '@/services/queueService';
import {
  Simulado,
  Questao,
  Alternativa,
  ProgressoSimulado,
  SimuladoImport,
  QuestaoPlayer,
  SimuladoPlayer,
  ProgressoPlayer,
  ResultadoSimulado,
} from '@/lib/simulados-types';
import { localDateStr } from '@/utils/date';

// ============================================================
// HELPERS
// ============================================================

function nowIso(): string {
  return new Date().toISOString();
}

function isOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}

function chunkArray<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) chunks.push(arr.slice(i, i + size));
  return chunks;
}

// Serializa escritas por chave (evita race no RxDB)
const saveQueues = new Map<string, Promise<any>>();
function serializar<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const anterior = saveQueues.get(key) || Promise.resolve();
  const proxima = anterior.then(() => fn()).catch((e) => {
    console.warn('⚠️ Erro na fila serializada:', e);
    return undefined as any;
  });
  saveQueues.set(key, proxima);
  proxima.finally(() => {
    if (saveQueues.get(key) === proxima) saveQueues.delete(key);
  });
  return proxima;
}

// ============================================================
// 1. LISTAR SIMULADOS
// ============================================================

export async function getSimulados(userIdParam?: string): Promise<{ success: boolean; data?: Simulado[]; error?: string }> {
  try {
    const meuId = userIdParam || localStorage.getItem('revisaflash_user_id') || '';
    if (!meuId) return { success: true, data: [] };

    const db = await getDb();
    const docs = await db.simulados.find({ selector: { created_by: meuId, isdeleted: false } }).exec();
    let simulados: Simulado[] = docs.map((d: any) => d.toJSON());

    if (simulados.length === 0 && isOnline()) {
      try {
        const client = await getSupabaseWithToken();
        const { data } = await client.from('simulados').select('*').eq('created_by', meuId).eq('isdeleted', false);
        for (const doc of data || []) {
          const ex = await db.simulados.findOne({ selector: { id: doc.id } }).exec();
          if (!ex) await db.simulados.insert(doc).catch(() => {});
        }
        simulados = (data || []) as Simulado[];
      } catch (e) {
        console.warn('⚠️ Fallback getSimulados falhou:', e);
      }
    }

    const questoes = await db.questoes.find({ selector: {} }).exec();
    const contagemPorSimulado: Record<string, number> = {};
    for (const q of questoes) {
      const j: any = q.toJSON();
      if (j.isdeleted) continue;
      contagemPorSimulado[j.simulado_id] = (contagemPorSimulado[j.simulado_id] || 0) + 1;
    }

    simulados = simulados.map((s) => ({
      ...s,
      questoes_count: contagemPorSimulado[s.id] || 0,
    }));
    simulados.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));

    return { success: true, data: simulados };
  } catch (error: any) {
    console.error('Erro ao buscar simulados:', error);
    return { success: false, error: error.message };
  }
}

// ============================================================
// 2. BUSCAR SIMULADO COMPLETO
// ============================================================

export async function getSimuladoCompleto(
  simuladoId: string
): Promise<{ success: boolean; data?: SimuladoPlayer; error?: string }> {
  try {
    const db = await getDb();

    let simDoc = await db.simulados.findOne({ selector: { id: simuladoId } }).exec();
    let qDocs = await db.questoes.find({
      selector: { simulado_id: simuladoId, isdeleted: false },
    }).exec();

    const precisaBuscar = (!simDoc || qDocs.length === 0);
    if (precisaBuscar && isOnline()) {
      try {
        const client = await getSupabaseWithToken();

        if (!simDoc) {
          const { data: sim } = await client
            .from('simulados')
            .select('*')
            .eq('id', simuladoId)
            .eq('isdeleted', false)
            .maybeSingle();
          if (sim) await db.simulados.insert(sim).catch(() => {});
        }

        const { data: qs } = await client
          .from('questoes')
          .select('*')
          .eq('simulado_id', simuladoId)
          .eq('isdeleted', false);

        for (const q of qs || []) {
          const ex = await db.questoes.findOne({ selector: { id: q.id } }).exec();
          if (!ex) await db.questoes.insert(q).catch(() => {});
        }

        const qIds = (qs || []).map((q: any) => q.id);
        for (const chunk of chunkArray(qIds, 100)) {
          const { data: alts } = await client
            .from('alternativas')
            .select('*')
            .in('questao_id', chunk)
            .eq('isdeleted', false);
          for (const a of alts || []) {
            const ex = await db.alternativas.findOne({ selector: { id: a.id } }).exec();
            if (!ex) await db.alternativas.insert(a).catch(() => {});
          }
        }

        simDoc = await db.simulados.findOne({ selector: { id: simuladoId } }).exec();
        qDocs = await db.questoes.find({
          selector: { simulado_id: simuladoId, isdeleted: false },
        }).exec();
      } catch (e) {
        console.warn('⚠️ Fallback online do simulado falhou:', e);
      }
    }

    if (!simDoc) return { success: false, error: 'Simulado não encontrado' };
    const simulado: any = simDoc.toJSON();

    if (qDocs.length === 0) {
      if (!isOnline()) {
        return {
          success: false,
          error: 'Este simulado ainda não foi baixado. Conecte-se à internet uma vez para baixá-lo.',
        };
      }
      return { success: false, error: 'Este simulado não possui questões cadastradas.' };
    }

    const questoes = qDocs
      .map((d: any) => d.toJSON())
      .sort((a: any, b: any) => (a.numero || 0) - (b.numero || 0));

    const questoesComAlt: QuestaoPlayer[] = [];
    for (const q of questoes) {
      const altDocs = await db.alternativas.find({
        selector: { questao_id: q.id, isdeleted: false },
      }).exec();
      const alternativas: Alternativa[] = altDocs
        .map((d: any) => d.toJSON())
        .sort((a: any, b: any) => (a.letra || '').localeCompare(b.letra || ''));
      questoesComAlt.push({ ...q, alternativas });
    }

    return { success: true, data: { ...simulado, questoes: questoesComAlt } };
  } catch (error: any) {
    console.error('Erro ao buscar simulado completo:', error);
    return { success: false, error: error.message };
  }
}

// ============================================================
// 3. BUSCAR PROGRESSO
// ============================================================

export async function getProgresso(
  simuladoId: string,
  userId: string
): Promise<{ success: boolean; data?: ProgressoSimulado; error?: string }> {
  try {
    const db = await getDb();
    let doc = await db.progresso_simulado.findOne({
      selector: { simulado_id: simuladoId, user_id: userId, isdeleted: false },
    }).exec();

    if (!doc && isOnline()) {
      try {
        const client = await getSupabaseWithToken();
        const { data } = await client
          .from('progresso_simulado')
          .select('*')
          .eq('simulado_id', simuladoId)
          .eq('user_id', userId)
          .eq('isdeleted', false)
          .maybeSingle();
        if (data) {
          await db.progresso_simulado.insert(data).catch(() => {});
          doc = await db.progresso_simulado.findOne({ selector: { id: data.id } }).exec();
        }
      } catch (e) {
        console.warn('⚠️ Fallback getProgresso falhou:', e);
      }
    }

    return { success: true, data: doc ? (doc.toJSON() as ProgressoSimulado) : undefined };
  } catch (error: any) {
    console.error('Erro ao buscar progresso:', error);
    return { success: false, error: error.message };
  }
}

// ============================================================
// 4. SALVAR PROGRESSO — serializado + merge seguro
// ============================================================

export async function salvarProgresso(
  simuladoId: string,
  userId: string,
  progresso: Partial<Omit<ProgressoSimulado, 'id' | 'simulado_id' | 'user_id' | 'created_at'>>
): Promise<{ success: boolean; data?: ProgressoSimulado; error?: string }> {
  const lockKey = `progresso_simulado:${simuladoId}:${userId}`;

  return serializar(lockKey, async () => {
    try {
      const db = await getDb();
      const now = nowIso();

      const existing = await db.progresso_simulado.findOne({
        selector: { simulado_id: simuladoId, user_id: userId, isdeleted: false },
      }).exec();

      const existingRespostas: any = existing?.get('respostas') || {};
      const existingMarcadas: any = existing?.get('marcadas') || [];
      const existingTempo: number = existing?.get('tempo_decorrido') || 0;

      const novasRespostas = progresso.respostas ?? existingRespostas;
      const novasMarcadas = progresso.marcadas ?? existingMarcadas;
      const novoTempo = progresso.tempo_decorrido ?? existingTempo;

      const veioVazio =
        Object.keys(progresso.respostas || {}).length === 0 &&
        (progresso.marcadas || []).length === 0 &&
        (progresso.tempo_decorrido || 0) === 0;
      const jaTemDados =
        Object.keys(existingRespostas).length > 0 ||
        existingMarcadas.length > 0 ||
        existingTempo > 0;

      if (veioVazio && jaTemDados) {
        console.log('⏭️ Ignorando save com dados vazios (já tem progresso)');
        return {
          success: true,
          data: existing ? (existing.toJSON() as ProgressoSimulado) : undefined,
        };
      }

      if (existing) {
        const patch = {
          respostas: novasRespostas,
          eliminadas: progresso.eliminadas ?? existing.get('eliminadas') ?? {},
          marcadas: novasMarcadas,
          tempo_decorrido: novoTempo,
          status: progresso.status ?? existing.get('status') ?? 'em-andamento',
          updated_at: now,
        };
        await existing.patch(patch);
        await enqueueOperation('update', 'progresso_simulado', {
          id: existing.get('id'), ...patch,
        });
        const updated: any = (await db.progresso_simulado.findOne({
          selector: { id: existing.get('id') },
        }).exec())?.toJSON();
        return { success: true, data: updated };
      } else {
        const doc = {
          id: crypto.randomUUID(),
          simulado_id: simuladoId,
          user_id: userId,
          respostas: progresso.respostas || {},
          eliminadas: progresso.eliminadas || {},
          marcadas: progresso.marcadas || [],
          tempo_decorrido: progresso.tempo_decorrido || 0,
          status: progresso.status || 'em-andamento',
          created_at: now,
          updated_at: now,
          isdeleted: false,
        };
        await db.progresso_simulado.insert(doc);
        await enqueueOperation('create', 'progresso_simulado', doc);
        return { success: true, data: doc as any };
      }
    } catch (error: any) {
      console.error('Erro ao salvar progresso:', error);
      return { success: false, error: error.message };
    }
  });
}

// ============================================================
// 5. FINALIZAR SIMULADO
// ============================================================

export async function finalizarSimulado(
  simuladoId: string,
  userId: string,
  resultado: { acertos: number; erros: number; naoRespondidas: number; tempoDecorrido: number },
  respostas: Record<number, string>,
  areas: Record<number, string>
): Promise<{ success: boolean; error?: string }> {
  try {
    const db = await getDb();
    const now = nowIso();

    const totalQuestoes = resultado.acertos + resultado.erros + resultado.naoRespondidas;
    const porcentagem = totalQuestoes > 0 ? Math.round((resultado.acertos / totalQuestoes) * 100) : 0;

    const progDoc = await db.progresso_simulado.findOne({
      selector: { simulado_id: simuladoId, user_id: userId, isdeleted: false },
    }).exec();
    if (progDoc) {
      await progDoc.patch({ status: 'concluido', updated_at: now });
      await enqueueOperation('update', 'progresso_simulado', {
        id: progDoc.get('id'), status: 'concluido', updated_at: now,
      });
    }

    const simDoc = await db.simulados.findOne({ selector: { id: simuladoId } }).exec();
    const sim: any = simDoc ? simDoc.toJSON() : { titulo: 'Simulado', area: 'Não categorizada' };

    const today = localDateStr();
    const studyRecord = {
      id: crypto.randomUUID(),
      user_id: userId,
      date: today,
      type: 'pratico',
      discipline: sim.area || 'Não categorizada',
      topic: sim.titulo || 'Simulado',
      duration: Math.round(resultado.tempoDecorrido / 60),
      material: null,
      questionsCount: totalQuestoes,
      correctCount: resultado.acertos,
      wrongCount: resultado.erros,
      source: 'simulado',
      observations: `Simulado finalizado: ${sim.titulo || ''}`,
      createdAt: now,
      updated_at: now,
      isDeleted: false,
    };
    await db.study_records.insert(studyRecord).catch((e) => {
      console.warn('⚠️ Erro ao inserir study_record local:', e);
    });

    const resultadoDoc = {
      id: crypto.randomUUID(),
      simulado_id: simuladoId,
      user_id: userId,
      total_questoes: totalQuestoes,
      acertos: resultado.acertos,
      erros: resultado.erros,
      nao_respondidas: resultado.naoRespondidas,
      porcentagem,
      tempo_segundos: resultado.tempoDecorrido,
      respostas: respostas || {},
      areas: areas || {},
      comentarios_gerais: null,
      // Guarda o título/área no próprio resultado para o histórico nunca
      // depender de o simulado ainda existir no banco local.
      simulado_titulo: sim.titulo || null,
      simulado_area: sim.area || null,
      created_at: now,
      updated_at: now,
      isdeleted: false,
    };
    await db.resultados_simulado.insert(resultadoDoc);
    await enqueueOperation('create', 'resultados_simulado', resultadoDoc);

    return { success: true };
  } catch (error: any) {
    console.error('Erro ao finalizar simulado:', error);
    return { success: false, error: error.message };
  }
}

// ============================================================
// 6. IMPORTAR SIMULADO
// ============================================================

export async function importarSimulado(
  dados: SimuladoImport,
  userId: string
): Promise<{ success: boolean; simuladoId?: string; error?: string }> {
  try {
    if (!userId) return { success: false, error: 'Usuário não autenticado' };
    if (!isOnline()) {
      return {
        success: false,
        error: 'Você está offline. A importação de simulados precisa de conexão com a internet.',
      };
    }

    const userIdStr = String(userId);
    const supabaseClient = await getSupabaseWithToken();
    const simuladoId = crypto.randomUUID();

    // Upload de imagens base64 (se houver)
    const { uploadImagemQuestao } = await import('@/services/listaService');

    const questoesFormatadas: any[] = [];
    for (let index = 0; index < dados.questoes.length; index++) {
      const q = dados.questoes[index];
      const tipo = q.tipo || 'multipla_escolha';

      // Faz upload da imagem base64, se houver
      let imagemUrl: string | null = q.imagem_url || null;
      if (q.imagem_base64) {
        try {
          const upload = await uploadImagemQuestao(q.imagem_base64, userIdStr);
          if (upload.success && upload.url) imagemUrl = upload.url;
        } catch (e) {
          console.warn('⚠️ Falha ao subir imagem da questão', q.numero, e);
        }
      }

      const item: any = {
        numero: q.numero || index + 1,
        tipo,
        enunciado: q.enunciado || '',
        area: q.area || null,
        comentario_geral: q.comentario_geral || null,
        imagem_url: imagemUrl,
        sublinhados_enunciado: q.sublinhados_enunciado || null,
        sublinhados_comentario: q.sublinhados_comentario || null,
        negritos_enunciado: q.negritos_enunciado || null,
        negritos_comentario: q.negritos_comentario || null,
        italicos_enunciado: q.italicos_enunciado || null,
        italicos_comentario: q.italicos_comentario || null,
      };

      if (tipo === 'multipla_escolha') {
        item.alternativas = (q.alternativas || []).map((a, i) => ({
          letra: a.letra || String.fromCharCode(65 + (i % 5)),
          texto: a.texto || '',
          correta: a.correta || false,
          comentario: a.comentario || null,
          sublinhados: a.sublinhados || null,
          negritos: a.negritos || null,
          italicos: a.italicos || null,
        }));
      } else {
        item.correta = q.correta === true;
      }

      questoesFormatadas.push(item);
    }

    const { data, error } = await supabaseClient
      .rpc('importar_simulado', {
        p_id: simuladoId,
        p_titulo: dados.titulo,
        p_descricao: dados.descricao || null,
        p_area: dados.area,
        p_nivel: dados.nivel,
        p_banca: dados.banca,
        p_ano: dados.ano,
        p_tempo_total: dados.tempo_total,
        p_created_by: userIdStr,
        p_questoes: questoesFormatadas,
      });

    if (error) throw error;

    if (data && data.success === true) {
      import('@/lib/db').then(({ syncWithSupabase }) => {
        syncWithSupabase(userId).catch(() => {});
      });
      return { success: true, simuladoId };
    }
    return { success: false, error: data?.error || 'Erro desconhecido na RPC' };
  } catch (error: any) {
    console.error('Erro ao importar simulado:', error);
    return { success: false, error: error.message };
  }
}

// ============================================================
// 7. EXCLUIR SIMULADO
// ============================================================

/** Só a dona (created_by) pode alterar o simulado e suas questões. Simulado de amiga é somente leitura. */
async function souDonoDoSimulado(db: any, simuladoId: string, userId: string): Promise<boolean> {
  const sim = await db.simulados.findOne({ selector: { id: simuladoId } }).exec();
  return !!sim && sim.get('created_by') === userId;
}

export async function excluirSimulado(
  simuladoId: string,
  userId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const db = await getDb();
    const now = nowIso();
        // Só a dona pode excluir o simulado (as amigas usam "Sair do compartilhamento")
    const simDono = await db.simulados.findOne({ selector: { id: simuladoId } }).exec();
    if (!simDono || simDono.get('created_by') !== userId) {
      return { success: false, error: 'Só a dona do simulado pode excluí-lo.' };
    }
    const progs = await db.progresso_simulado.find({
      selector: { simulado_id: simuladoId, user_id: userId, isdeleted: false },
    }).exec();
    for (const p of progs) {
      await p.patch({ isdeleted: true, updated_at: now });
      await enqueueOperation('update', 'progresso_simulado', {
        id: p.get('id'), isdeleted: true, updated_at: now,
      });
    }

    const results = await db.resultados_simulado.find({
      selector: { simulado_id: simuladoId, user_id: userId, isdeleted: false },
    }).exec();
    for (const r of results) {
      await r.patch({ isdeleted: true, updated_at: now });
      await enqueueOperation('update', 'resultados_simulado', {
        id: r.get('id'), isdeleted: true, updated_at: now,
      });
    }

    const simDoc = await db.simulados.findOne({ selector: { id: simuladoId } }).exec();
      if (simDoc && simDoc.get('created_by') === userId) {
      await simDoc.patch({ isdeleted: true, updated_at: now });
      await enqueueOperation('update', 'simulados', { id: simuladoId, isdeleted: true, updated_at: now });
    }

    return { success: true };
  } catch (error: any) {
    console.error('Erro ao excluir simulado:', error);
    return { success: false, error: error.message };
  }
}

// ============================================================
// 8. ATUALIZAR SIMULADO
// ============================================================

export async function atualizarSimulado(
  simuladoId: string,
  userId: string,
  dados: {
    titulo: string;
    descricao: string | null;
    area: string;
    nivel: 'Básico' | 'Intermediário' | 'Avançado';
    banca: string;
    ano: number;
    tempo_total: number;
  }
): Promise<{ success: boolean; error?: string }> {
  try {
    const db = await getDb();
    const now = nowIso();
    const patch = { ...dados, updated_at: now };

    const doc = await db.simulados.findOne({ selector: { id: simuladoId } }).exec();
    if (!doc) return { success: false, error: 'Simulado não encontrado' };
    if (doc.get('created_by') !== userId) {
      return { success: false, error: 'Só a dona do simulado pode editá-lo.' };
    }
    await doc.patch(patch);
    await enqueueOperation('update', 'simulados', { id: simuladoId, ...patch });

    return { success: true };
  } catch (error: any) {
    console.error('Erro ao atualizar simulado:', error);
    return { success: false, error: error.message };
  }
}

// ============================================================
// 9. SALVAR RESULTADO
// ============================================================

export async function salvarResultadoSimulado(
  simuladoId: string,
  userId: string,
  resultado: {
    totalQuestoes: number;
    acertos: number;
    erros: number;
    naoRespondidas: number;
    porcentagem: number;
    tempoDecorrido: number;
  }
): Promise<{ success: boolean; error?: string }> {
  try {
    const db = await getDb();
    const now = nowIso();
    const doc = {
      id: crypto.randomUUID(),
      simulado_id: simuladoId,
      user_id: userId,
      total_questoes: resultado.totalQuestoes,
      acertos: resultado.acertos,
      erros: resultado.erros,
      nao_respondidas: resultado.naoRespondidas,
      porcentagem: resultado.porcentagem,
      tempo_segundos: resultado.tempoDecorrido,
      respostas: {},
      areas: {},
      comentarios_gerais: null,
      created_at: now,
      updated_at: now,
      isdeleted: false,
    };
    await db.resultados_simulado.insert(doc);
    await enqueueOperation('create', 'resultados_simulado', doc);
    return { success: true };
  } catch (error: any) {
    console.error('Erro ao salvar resultado:', error);
    return { success: false, error: error.message };
  }
}

// ============================================================
// 10. BUSCAR RESULTADO
// ============================================================

export async function buscarResultadoSimulado(
  simuladoId: string,
  userId: string
): Promise<{ success: boolean; data?: any; error?: string }> {
  try {
    const db = await getDb();
    const docs = await db.resultados_simulado.find({
      selector: { simulado_id: simuladoId, user_id: userId, isdeleted: false },
    }).exec();
    if (docs.length === 0) return { success: true, data: undefined };

    const sorted = docs
      .map((d: any) => d.toJSON())
      .sort((a: any, b: any) => (b.created_at || '').localeCompare(a.created_at || ''));
    return { success: true, data: sorted[0] };
  } catch (error: any) {
    console.error('Erro ao buscar resultado:', error);
    return { success: false, error: error.message };
  }
}

// ============================================================
// 11. BUSCAR TODOS OS RESULTADOS DO USUÁRIO
// ============================================================

export async function buscarResultadosDoUsuario(
  userId: string
): Promise<{ success: boolean; data?: any[]; error?: string }> {
  try {
    const db = await getDb();
    const docs = await db.resultados_simulado.find({
      selector: { user_id: userId, isdeleted: false },
    }).exec();
       const ordenados = docs
      .map((d: any) => d.toJSON())
      .sort((a: any, b: any) => (b.created_at || '').localeCompare(a.created_at || ''));
    const data = await anexarTitulos(db, ordenados);
    return { success: true, data };
  } catch (error: any) {
    console.error('Erro ao buscar resultados:', error);
    return { success: false, error: error.message };
  }
}

// ============================================================
// 12. BUSCAR HISTÓRICO COMPLETO
// ============================================================

export async function buscarHistoricoCompleto(
  userId: string,
  limit: number = 10,
  offset: number = 0
): Promise<{ success: boolean; data?: any; error?: string }> {
  try {
    const db = await getDb();
    const docs = await db.resultados_simulado.find({
      selector: { user_id: userId, isdeleted: false },
    }).exec();
    const all = docs
      .map((d: any) => d.toJSON())
      .sort((a: any, b: any) => (b.created_at || '').localeCompare(a.created_at || ''));
        const slice = await anexarTitulos(db, all.slice(offset, offset + limit));
    return { success: true, data: { total: all.length, resultados: slice } };
  } catch (error: any) {
    console.error('Erro ao buscar histórico:', error);
    return { success: false, error: error.message };
  }
}

// ============================================================
// 13. SALVAR COMENTÁRIO GERAL
// ============================================================

export async function salvarComentarioGeral(
  resultadoId: string,
  userId: string,
  comentario: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const db = await getDb();
    const now = nowIso();
    // findOne(id) e não findOne({ selector: { id, ... } }): no RxDB 14.0.0 + Dexie juntar o id com outro campo dá DataError do IDBKeyRange.
    const found = await db.resultados_simulado.findOne(resultadoId).exec();
    const doc = found && found.toJSON().user_id === userId ? found : null;
    if (!doc) return { success: false, error: 'Resultado não encontrado' };

    await doc.patch({ comentarios_gerais: comentario, updated_at: now });
    await enqueueOperation('update', 'resultados_simulado', {
      id: resultadoId, comentarios_gerais: comentario, updated_at: now,
    });

    return { success: true };
  } catch (error: any) {
    console.error('Erro ao salvar comentário geral:', error);
    return { success: false, error: error.message };
  }
}

// ============================================================
// 14. SALVAR COMENTÁRIO DE QUESTÃO
// ============================================================

export async function salvarComentarioQuestao(
  resultadoId: string,
  questaoNumero: number,
  comentario: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const db = await getDb();
    const now = nowIso();
    const doc = await db.resultados_simulado.findOne({
      selector: { id: resultadoId },
    }).exec();
    if (!doc) return { success: false, error: 'Resultado não encontrado' };

    const respostas: any = doc.get('respostas') || {};
    respostas[`__comentario_q_${questaoNumero}`] = comentario;

    await doc.patch({ respostas, updated_at: now });
    await enqueueOperation('update', 'resultados_simulado', {
      id: resultadoId, respostas, updated_at: now,
    });

    return { success: true };
  } catch (error: any) {
    console.error('Erro ao salvar comentário da questão:', error);
    return { success: false, error: error.message };
  }
}

// ============================================================
// 15. BUSCAR COMENTÁRIOS
// ============================================================

export async function buscarComentariosResultado(
  resultadoId: string
): Promise<{ success: boolean; data?: any[]; error?: string }> {
  try {
    const db = await getDb();
    const doc = await db.resultados_simulado.findOne({
      selector: { id: resultadoId },
    }).exec();
    if (!doc) return { success: true, data: [] };

    const respostas: any = doc.get('respostas') || {};
    const comentarios: any[] = [];
    for (const key of Object.keys(respostas)) {
      if (key.startsWith('__comentario_q_')) {
        const num = Number(key.replace('__comentario_q_', ''));
        comentarios.push({ questao_numero: num, comentario: respostas[key] });
      }
    }
    return { success: true, data: comentarios };
  } catch (error: any) {
    console.error('Erro ao buscar comentários:', error);
    return { success: false, error: error.message };
  }
}

// ============================================================
// 16. CALCULAR RESULTADO
// ============================================================

export function calcularResultado(
  questoes: QuestaoPlayer[],
  respostas: Record<number, string>
): ResultadoSimulado {
  const total = questoes.length;
  let acertos = 0;
  let erros = 0;
  let naoRespondidas = 0;

  for (const q of questoes) {
    const resposta = respostas[q.numero];
    if (!resposta) { naoRespondidas++; continue; }
    const correta = q.alternativas.find(a => a.correta)?.letra;
    if (resposta === correta) acertos++;
    else erros++;
  }

  const respondidas = acertos + erros;
  const porcentagem = total > 0 ? Math.round((acertos / total) * 100) : 0;

  return {
    simuladoId: questoes[0]?.simulado_id || '',
    totalQuestoes: total,
    respondidas,
    acertos,
    erros,
    naoRespondidas,
    porcentagem,
    tempoDecorrido: 0,
  };
}

// ============================================================
// 17. RESETAR PROGRESSO DO SIMULADO
// ============================================================
export async function resetarProgressoSimulado(
  simuladoId: string,
  userId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const db = await getDb();
    const now = nowIso();
    const doc = await db.progresso_simulado.findOne({
      selector: { simulado_id: simuladoId, user_id: userId, isdeleted: false },
    }).exec();
    if (doc) {
      await doc.patch({ isdeleted: true, updated_at: now });
      await enqueueOperation('update', 'progresso_simulado', {
        id: doc.get('id'), isdeleted: true, updated_at: now,
      });
    }
    return { success: true };
  } catch (error: any) {
    console.error('Erro ao resetar progresso do simulado:', error);
    return { success: false, error: error.message };
  }
}

// ============================================================
// AUXILIAR — apaga study_records vinculados a um simulado.
// ============================================================
async function apagarStudyRecordsDoSimulado(
  userId: string,
  tituloSimulado: string,
  createdAts: string[]
): Promise<void> {
  if (!tituloSimulado || createdAts.length === 0) return;
  const db = await getDb();
  const now = nowIso();
  const docs = await db.study_records.find({
    selector: {
      user_id: userId,
      source: 'simulado',
      topic: tituloSimulado,
    },
  }).exec();

  for (const d of docs) {
    if (d.get('isDeleted')) continue;
    const recordCreatedAt = d.get('createdAt') || '';
    const match = createdAts.some(ts => {
      const diff = Math.abs(
        new Date(recordCreatedAt).getTime() - new Date(ts).getTime()
      );
      return diff < 10_000;
    });
    if (!match) continue;
    await d.patch({ isDeleted: true, updated_at: now });
  }
}

// ============================================================
// 18. EXCLUIR UM RESULTADO DE SIMULADO
// ============================================================
export async function excluirResultadoSimulado(
  resultadoId: string,
  userId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const db = await getDb();
    const now = nowIso();
    const doc = await db.resultados_simulado.findOne({
      selector: { id: resultadoId },
    }).exec();
    if (!doc || doc.get('user_id') !== userId) {
      return { success: false, error: 'Resultado não encontrado' };
    }

    const simuladoId = doc.get('simulado_id');
    const createdAt = doc.get('created_at') || now;

    await doc.patch({ isdeleted: true, updated_at: now });
    await enqueueOperation('update', 'resultados_simulado', {
      id: resultadoId, isdeleted: true, updated_at: now,
    });

    try {
      const simDoc = await db.simulados.findOne({ selector: { id: simuladoId } }).exec();
      const titulo = simDoc ? simDoc.get('titulo') : '';
      if (titulo) {
        await apagarStudyRecordsDoSimulado(userId, titulo, [createdAt]);
      }
    } catch (e) {
      console.warn('⚠️ Não foi possível apagar study_records do simulado:', e);
    }

    return { success: true };
  } catch (error: any) {
    console.error('Erro ao excluir resultado de simulado:', error);
    return { success: false, error: error.message };
  }
}

// ============================================================
// 19. EXCLUIR TODOS OS RESULTADOS DE UM SIMULADO
// ============================================================
export async function excluirTodosResultadosSimulado(
  simuladoId: string,
  userId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const db = await getDb();
    const now = nowIso();
    const docs = await db.resultados_simulado.find({
      selector: { simulado_id: simuladoId, user_id: userId, isdeleted: false },
    }).exec();

    const createdAts: string[] = [];
    for (const d of docs) {
      const createdAt = d.get('created_at') || now;
      createdAts.push(createdAt);
      await d.patch({ isdeleted: true, updated_at: now });
      await enqueueOperation('update', 'resultados_simulado', {
        id: d.get('id'), isdeleted: true, updated_at: now,
      });
    }

    try {
      const simDoc = await db.simulados.findOne({ selector: { id: simuladoId } }).exec();
      const titulo = simDoc ? simDoc.get('titulo') : '';
      if (titulo && createdAts.length > 0) {
        await apagarStudyRecordsDoSimulado(userId, titulo, createdAts);
      }
    } catch (e) {
      console.warn('⚠️ Não foi possível apagar study_records do simulado:', e);
    }

    return { success: true };
  } catch (error: any) {
    console.error('Erro ao excluir todos os resultados do simulado:', error);
    return { success: false, error: error.message };
  }
}

// ============================================================
// 20. BUSCAR UMA QUESTÃO DO SIMULADO (com alternativas)
// ============================================================

export async function buscarQuestaoSimulado(
  questaoId: string
): Promise<{ success: boolean; data?: any; error?: string }> {
  try {
    const db = await getDb();
    const doc = await db.questoes.findOne({ selector: { id: questaoId } }).exec();
    if (!doc) return { success: false, error: 'Questão não encontrada' };

    const q: any = doc.toJSON();
    if (q.isdeleted) return { success: false, error: 'Questão não encontrada' };

    const altDocs = await db.alternativas.find({
      selector: { questao_id: questaoId, isdeleted: false },
    }).exec();
    const alternativas = altDocs
      .map((d: any) => d.toJSON())
      .sort((a: any, b: any) => (a.letra || '').localeCompare(b.letra || ''));

    return { success: true, data: { ...q, alternativas } };
  } catch (error: any) {
    console.error('Erro ao buscar questão do simulado:', error);
    return { success: false, error: error.message };
  }
}

// ============================================================
// 21. CRIAR QUESTÃO NO SIMULADO
// ============================================================

export async function criarQuestaoNoSimulado(
  simuladoId: string,
  userId: string,
  dados: {
    tipo: 'multipla_escolha' | 'certo_errado';
    enunciado: string;
    area: string | null;
    imagem_url: string | null;
    comentario_geral: string | null;
    sublinhados_enunciado?: { inicio: number; fim: number }[] | null;
    sublinhados_comentario?: { inicio: number; fim: number }[] | null;
    alternativas: { 
      letra: string; 
      texto: string; 
      correta: boolean; 
      comentario: string | null;
      sublinhados?: { inicio: number; fim: number }[] | null; // <-- ADICIONE
      negritos?: { inicio: number; fim: number }[] | null;    // <-- ADICIONE
      italicos?: { inicio: number; fim: number }[] | null;    // <-- ADICIONE
    }[] | null;
    gabarito_ce: boolean | null;
  }
): Promise<{ success: boolean; questaoId?: string; error?: string }> {
  try {
    if (!dados.enunciado || dados.enunciado.trim().length === 0) {
      return { success: false, error: 'Enunciado é obrigatório' };
    }
    if (dados.tipo === 'multipla_escolha') {
      if (!dados.alternativas || dados.alternativas.length < 2) {
        return { success: false, error: 'Múltipla escolha precisa de pelo menos 2 alternativas' };
      }
      const corretas = dados.alternativas.filter((a) => a.correta).length;
      if (corretas !== 1) return { success: false, error: 'Marque exatamente uma alternativa correta' };
    }

    const db = await getDb();
    if (!(await souDonoDoSimulado(db, simuladoId, userId))) {
      return { success: false, error: 'Só a dona do simulado pode adicionar questões.' };
    }
    const questaoId = crypto.randomUUID();
    const now = nowIso();

    // Descobre o próximo número disponível
    const existentes = await db.questoes.find({ selector: { simulado_id: simuladoId } }).exec();
    const nums = existentes.map((d: any) => d.get('numero') || 0);
    const proximoNumero = nums.length > 0 ? Math.max(...nums) + 1 : 1;

    const questaoDoc = {
      id: questaoId,
      simulado_id: simuladoId,
      numero: proximoNumero,
      enunciado: dados.enunciado.trim(),
      area: dados.area?.trim() || null,
      comentario_geral: dados.comentario_geral?.trim() || null,
      imagem_url: dados.imagem_url,
      sublinhados_enunciado: dados.sublinhados_enunciado || null,
      sublinhados_comentario: dados.sublinhados_comentario || null,
      gabarito_ce: dados.tipo === 'certo_errado' ? dados.gabarito_ce : null,
      created_at: now,
      updated_at: now,
      isdeleted: false,
    };
    await db.questoes.insert(questaoDoc);
    await enqueueOperation('create', 'questoes', questaoDoc);

    if (dados.tipo === 'multipla_escolha' && dados.alternativas) {
      for (const alt of dados.alternativas) {
        const altDoc = {
          id: crypto.randomUUID(),
          questao_id: questaoId,
          letra: alt.letra,
          texto: alt.texto.trim(),
          correta: alt.correta,
          comentario: alt.comentario?.trim() || null,
          sublinhados: alt.sublinhados || null,
          negritos: alt.negritos || null,
          italicos: alt.italicos || null,
          created_at: now,
          updated_at: now,
          isdeleted: false,
        };
        await db.alternativas.insert(altDoc);
        await enqueueOperation('create', 'alternativas', altDoc);
      }
    }

    return { success: true, questaoId };
  } catch (error: any) {
    console.error('Erro ao criar questão no simulado:', error);
    return { success: false, error: error.message };
  }
}

// ============================================================
// 22. ATUALIZAR QUESTÃO DO SIMULADO
// ============================================================

export async function atualizarQuestaoSimulado(
  questaoId: string,
  userId: string,
  dados: {
    tipo: 'multipla_escolha' | 'certo_errado';
    enunciado: string;
    area: string | null;
    imagem_url: string | null;
    comentario_geral: string | null;
    sublinhados_enunciado?: { inicio: number; fim: number }[] | null;
    sublinhados_comentario?: { inicio: number; fim: number }[] | null;
    alternativas: { 
      letra: string; 
      texto: string; 
      correta: boolean; 
      comentario: string | null;
      sublinhados?: { inicio: number; fim: number }[] | null; // <-- ADICIONE
      negritos?: { inicio: number; fim: number }[] | null;    // <-- ADICIONE
      italicos?: { inicio: number; fim: number }[] | null;    // <-- ADICIONE
    }[] | null;
    gabarito_ce: boolean | null;
  }
): Promise<{ success: boolean; error?: string }> {
  try {
    if (!dados.enunciado || dados.enunciado.trim().length === 0) {
      return { success: false, error: 'Enunciado é obrigatório' };
    }
    if (dados.tipo === 'multipla_escolha') {
      if (!dados.alternativas || dados.alternativas.length < 2) {
        return { success: false, error: 'Múltipla escolha precisa de pelo menos 2 alternativas' };
      }
      const corretas = dados.alternativas.filter((a) => a.correta).length;
      if (corretas !== 1) return { success: false, error: 'Marque exatamente uma alternativa correta' };
    }

    const db = await getDb();
    const now = nowIso();

    const doc = await db.questoes.findOne({ selector: { id: questaoId } }).exec();
    if (!doc) return { success: false, error: 'Questão não encontrada' };
    if (!(await souDonoDoSimulado(db, String(doc.get('simulado_id')), userId))) {
      return { success: false, error: 'Só a dona do simulado pode editar as questões.' };
    }

    // Atualiza a questão
    const patch = {
      tipo: dados.tipo,
      enunciado: dados.enunciado.trim(),
      area: dados.area?.trim() || null,
      comentario_geral: dados.comentario_geral?.trim() || null,
      imagem_url: dados.imagem_url,
      sublinhados_enunciado: dados.sublinhados_enunciado || null,
      sublinhados_comentario: dados.sublinhados_comentario || null,
      gabarito_ce: dados.tipo === 'certo_errado' ? dados.gabarito_ce : null,
      updated_at: now,
    };
    await doc.patch(patch);
    await enqueueOperation('update', 'questoes', { id: questaoId, ...patch });

    // Remove alternativas antigas (soft delete) e recria se multipla_escolha
    const antigas = await db.alternativas.find({
      selector: { questao_id: questaoId, isdeleted: false },
    }).exec();
    for (const a of antigas) {
      await a.patch({ isdeleted: true, updated_at: now });
      await enqueueOperation('update', 'alternativas', {
        id: a.get('id'), isdeleted: true, updated_at: now,
      });
    }

    if (dados.tipo === 'multipla_escolha' && dados.alternativas) {
      for (const alt of dados.alternativas) {
        const altDoc = {
          id: crypto.randomUUID(),
          questao_id: questaoId,
          letra: alt.letra,
          texto: alt.texto.trim(),
          correta: alt.correta,
          comentario: alt.comentario?.trim() || null,
          sublinhados: alt.sublinhados || null,
          negritos: alt.negritos || null,
          italicos: alt.italicos || null,
          created_at: now,
          updated_at: now,
          isdeleted: false,
        };
        await db.alternativas.insert(altDoc);
        await enqueueOperation('create', 'alternativas', altDoc);
      }
    }

    return { success: true };
  } catch (error: any) {
    console.error('Erro ao atualizar questão do simulado:', error);
    return { success: false, error: error.message };
  }
}

// ============================================================
// 23. REMOVER QUESTÃO DO SIMULADO
// ============================================================

export async function removerQuestaoDoSimulado(
  simuladoId: string,
  questaoId: string,
  userId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const db = await getDb();
    const now = nowIso();

    const qDoc = await db.questoes.findOne({ selector: { id: questaoId } }).exec();
    if (!qDoc) return { success: false, error: 'Questão não encontrada' };
    if (!(await souDonoDoSimulado(db, simuladoId, userId))) {
      return { success: false, error: 'Só a dona do simulado pode remover questões.' };
    }

    await qDoc.patch({ isdeleted: true, updated_at: now });
    await enqueueOperation('update', 'questoes', {
      id: questaoId, isdeleted: true, updated_at: now,
    });

    const alts = await db.alternativas.find({
      selector: { questao_id: questaoId, isdeleted: false },
    }).exec();
    for (const a of alts) {
      await a.patch({ isdeleted: true, updated_at: now });
      await enqueueOperation('update', 'alternativas', {
        id: a.get('id'), isdeleted: true, updated_at: now,
      });
    }

    return { success: true };
  } catch (error: any) {
    console.error('Erro ao remover questão do simulado:', error);
    return { success: false, error: error.message };
  }
}

// Acrescenta título e área do simulado aos resultados (inclusive de simulados de amigas)
async function anexarTitulos(db: any, resultados: any[]): Promise<any[]> {
  try {
    const ids = Array.from(new Set(resultados.map((r) => r.simulado_id).filter(Boolean)));
    if (ids.length === 0) return resultados;
    const sims = await db.simulados.find({ selector: { id: { $in: ids } } }).exec();
    const mapa: Record<string, any> = {};
    sims.forEach((s: any) => { mapa[s.get('id')] = s; });
    return resultados.map((r) => ({
      ...r,
      simulado_titulo: mapa[r.simulado_id]?.get('titulo') || r.simulado_titulo,
      simulado_area: mapa[r.simulado_id]?.get('area') || r.simulado_area,
    }));
  } catch (e) {
    console.warn('⚠️ Não consegui anexar títulos aos resultados:', e);
    return resultados;
  }
}

// ============================================================
// COPIAR SIMULADO DE OUTRA PESSOA PARA A MINHA CONTA
// ============================================================

// Baixa uma imagem pública e a envia de novo para a pasta de quem está copiando.
// Se falhar, devolve null (quem chama mantém o endereço original da imagem).
async function copiarImagemParaMinhaContaSimulado(url: string, userId: string): Promise<string | null> {
  try {
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const blob = await resp.blob();
    const base64: string = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    const { uploadImagemQuestao } = await import('@/services/listaService');
    const res = await uploadImagemQuestao(base64, userId);
    return res.success && res.url ? res.url : null;
  } catch {
    return null;
  }
}

// Copia só o CONTEÚDO do simulado (questões, alternativas, comentários, imagens).
// Respostas, progresso, grifos e resultados da dona original NÃO são copiados.
export async function copiarSimuladoParaMinhaConta(
  simuladoId: string,
  userId: string
): Promise<{ success: boolean; simuladoId?: string; imagensNaoCopiadas?: number; error?: string }> {
  try {
    if (!userId) return { success: false, error: 'Usuário não autenticado' };
    if (!isOnline()) {
      return {
        success: false,
        error: 'Você está offline. Copiar um simulado precisa de conexão com a internet.',
      };
    }

    const original = await getSimuladoCompleto(simuladoId);
    if (!original.success || !original.data) {
      return { success: false, error: original.error || 'Não consegui abrir o simulado original.' };
    }
    const sim: any = original.data;
    const userIdStr = String(userId);
    if (sim.created_by === userIdStr) {
      return { success: false, error: 'Este simulado já é seu.' };
    }

    let imagensNaoCopiadas = 0;
    const questoesFormatadas: any[] = [];
    for (let i = 0; i < sim.questoes.length; i++) {
      const q: any = sim.questoes[i];

      let imagemUrl: string | null = q.imagem_url || null;
      if (imagemUrl) {
        const nova = await copiarImagemParaMinhaContaSimulado(imagemUrl, userIdStr);
        if (nova) imagemUrl = nova;
        else imagensNaoCopiadas++;
      }

      const ehMultipla = !!(q.alternativas && q.alternativas.length > 0);
      const item: any = {
        numero: i + 1,
        tipo: ehMultipla ? 'multipla_escolha' : 'certo_errado',
        enunciado: q.enunciado || '',
        area: q.area || null,
        comentario_geral: q.comentario_geral || null,
        imagem_url: imagemUrl,
        sublinhados_enunciado: q.sublinhados_enunciado || null,
        sublinhados_comentario: q.sublinhados_comentario || null,
        negritos_enunciado: q.negritos_enunciado || null,
        negritos_comentario: q.negritos_comentario || null,
        italicos_enunciado: q.italicos_enunciado || null,
        italicos_comentario: q.italicos_comentario || null,
      };

      if (ehMultipla) {
        item.alternativas = q.alternativas.map((a: any, idx: number) => ({
          letra: a.letra || String.fromCharCode(65 + (idx % 5)),
          texto: a.texto || '',
          correta: a.correta || false,
          comentario: a.comentario || null,
          sublinhados: a.sublinhados || null,
          negritos: a.negritos || null,
          italicos: a.italicos || null,
        }));
      } else {
        item.correta = q.gabarito_ce === true;
      }

      questoesFormatadas.push(item);
    }

    const supabaseClient = await getSupabaseWithToken();
    const novoId = crypto.randomUUID();

    const { data, error } = await supabaseClient.rpc('importar_simulado', {
      p_id: novoId,
      p_titulo: sim.titulo,
      p_descricao: sim.descricao || null,
      p_area: sim.area,
      p_nivel: sim.nivel,
      p_banca: sim.banca,
      p_ano: sim.ano,
      p_tempo_total: sim.tempo_total,
      p_created_by: userIdStr,
      p_questoes: questoesFormatadas,
    });

    if (error) throw error;

    if (data && data.success === true) {
      import('@/lib/db').then(({ syncWithSupabase }) => {
        syncWithSupabase(userId).catch(() => {});
      });
      return { success: true, simuladoId: novoId, imagensNaoCopiadas };
    }
    return { success: false, error: data?.error || 'Erro desconhecido na RPC' };
  } catch (error: any) {
    console.error('Erro ao copiar simulado:', error);
    return { success: false, error: error.message };
  }
}