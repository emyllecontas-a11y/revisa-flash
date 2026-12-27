// src/services/cadernoService.ts
import { getDb } from '@/lib/db';
import { enqueueOperation, enqueueCreatesEmLote } from '@/services/queueService';
import { garantirQuestoesLocais } from '@/services/bancoQuestoesRemoto';
import type { QuestaoBanco } from '@/services/bancoQuestoesService';
export { type QuestaoBanco } from '@/services/bancoQuestoesService';

export interface CadernoResultado {
  id: string;
  user_id: string;
  caderno_id: string;
  total_questoes?: number;
  acertos: number;
  erros: number;
  nao_respondidas: number;
  tempo_segundos: number;
  porcentagem: number;
  respostas: Record<string, string>;
  created_at: string;
}

export interface CadernoTentativa {
  id: string;
  user_id: string;
  caderno_id: string;
  total_questoes?: number;
  acertos: number;
  erros: number;
  nao_respondidas: number;
  tempo_segundos: number;
  porcentagem: number;
  respostas: Record<string, string>;
  created_at: string;
}

export interface PastaCaderno {
  id: string;
  user_id: string;
  name: string;
  order: number;
  created_at: string;
  updated_at: string;
  isdeleted: boolean;
}

export interface Caderno {
  id: string;
  user_id: string;
  nome: string;
  descricao: string | null;
  pasta_id: string | null;
  created_at: string;
  updated_at: string;
  isdeleted: boolean;
  questoes_count?: number;
}

function nowIso() { return new Date().toISOString(); }

export async function getPastasCaderno(userId: string): Promise<{ success: boolean; data?: PastaCaderno[]; error?: string }> {
  if (!userId) return { success: false, error: 'Usuário não autenticado.' };
  try {
    const db = await getDb();
    const docs = await db.pastas_caderno.find({ selector: { user_id: userId, isdeleted: false } }).exec();
    const data = docs.map((d: any) => d.toJSON() as PastaCaderno);
    data.sort((a, b) => (a.order || 0) - (b.order || 0) || a.name.localeCompare(b.name));
    return { success: true, data };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Erro ao listar pastas.' };
  }
}

export async function getCadernos(userId: string): Promise<{ success: boolean; data?: Caderno[]; error?: string }> {
  if (!userId) return { success: false, error: 'Usuário não autenticado.' };
  try {
    const db = await getDb();
    const docs = await db.cadernos.find({ selector: { user_id: userId, isdeleted: false } }).exec();
    const data = docs.map((d: any) => d.toJSON() as Caderno);
    
    const links = await db.caderno_questoes.find().exec();
    const contagem: Record<string, number> = {};
    for (const link of links) {
      const cid = link.get('caderno_id');
      contagem[cid] = (contagem[cid] || 0) + 1;
    }

    data.forEach(c => { c.questoes_count = contagem[c.id] || 0; });
    data.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    return { success: true, data };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Erro ao listar cadernos.' };
  }
}

export async function criarPastaCaderno(userId: string, name: string): Promise<{ success: boolean; error?: string }> {
  if (!name.trim()) return { success: false, error: 'O nome da pasta é obrigatório.' };
  try {
    const db = await getDb();
    const agora = nowIso();
    const nova = { id: crypto.randomUUID(), user_id: userId, name: name.trim(), order: 0, created_at: agora, updated_at: agora, isdeleted: false };
    await db.pastas_caderno.insert(nova);
    await enqueueOperation('create', 'pastas_caderno', nova);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Erro ao criar pasta.' };
  }
}

export async function atualizarPasta(userId: string, id: string, name: string): Promise<{ success: boolean; error?: string }> {
  try {
    const db = await getDb();
    const doc = await db.pastas_caderno.findOne({ selector: { id } }).exec();
    if (!doc || doc.get('user_id') !== userId) return { success: false, error: 'Pasta não encontrada.' };
    const agora = nowIso();
    await doc.patch({ name: name.trim(), updated_at: agora });
    await enqueueOperation('update', 'pastas_caderno', { id, name: name.trim(), updated_at: agora });
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Erro ao atualizar pasta.' };
  }
}

export async function excluirPasta(userId: string, id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const db = await getDb();
    const doc = await db.pastas_caderno.findOne({ selector: { id } }).exec();
    if (!doc || doc.get('user_id') !== userId) return { success: false, error: 'Pasta não encontrada.' };
    const agora = nowIso();
    await doc.patch({ isdeleted: true, updated_at: agora });
    await enqueueOperation('update', 'pastas_caderno', { id, isdeleted: true, updated_at: agora });

    // Desvincula cadernos desta pasta (volta para "Sem pasta")
    const cadernos = await db.cadernos.find({ selector: { pasta_id: id, isdeleted: false } }).exec();
    for (const c of cadernos) {
      await c.patch({ pasta_id: null, updated_at: agora });
      await enqueueOperation('update', 'cadernos', { id: c.get('id'), pasta_id: null, updated_at: agora });
    }
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Erro ao excluir pasta.' };
  }
}

export async function criarCaderno(userId: string, nome: string, pastaId: string | null, questoesIds: string[]): Promise<{ success: boolean; error?: string }> {
  if (!nome.trim()) return { success: false, error: 'O nome do caderno é obrigatório.' };
  if (questoesIds.length === 0) return { success: false, error: 'Selecione pelo menos uma questão.' };

  try {
    const db = await getDb();
    const agora = nowIso();
    const cadernoId = crypto.randomUUID();

    const novoCaderno = { id: cadernoId, user_id: userId, nome: nome.trim(), descricao: null, pasta_id: pastaId === 'sem-pasta' ? null : pastaId, created_at: agora, updated_at: agora, isdeleted: false };
    await db.cadernos.insert(novoCaderno);
    await enqueueOperation('create', 'cadernos', novoCaderno);

    // As questões do caderno precisam estar no aparelho (o banco não é mais
    // baixado por inteiro). Offline, segue com as que já existem localmente.
    await garantirQuestoesLocais(questoesIds);

    // Vínculos em lote (antes: insert + enqueueOperation um a um, e cada
    // enqueueOperation varre a fila inteira).
    const links = questoesIds.map((qid, i) => ({
      id: crypto.randomUUID(), caderno_id: cadernoId, questao_banco_id: qid, ordem: i, created_at: agora,
    }));
    const LOTE = 200;
    const gravados: typeof links = [];
    for (let i = 0; i < links.length; i += LOTE) {
      const chunk = links.slice(i, i + LOTE);
      const res = await db.caderno_questoes.bulkInsert(chunk);
      const comErro = new Set((res.error || []).map((e: any) => String(e.documentId)));
      for (const l of chunk) if (!comErro.has(l.id)) gravados.push(l);
    }
    await enqueueCreatesEmLote('caderno_questoes', gravados);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Erro ao criar caderno.' };
  }
}

/**
 * Cria um caderno com ID fixo (determinístico).
 * Mesma lógica de criarCaderno, mas usa o ID fornecido.
 * Trata conflito de chave primária (documento já existe) como "já criado", sem erro.
 *
 * @param userId ID do usuário
 * @param cadernoId ID determinístico do caderno (já calculado externamente)
 * @param nome Nome do caderno
 * @param questoesIds Array de IDs das questões do banco
 * @param linkIdFn Função opcional para gerar IDs determinísticos dos vínculos (caderno_questoes).
 *                 Recebe (cadernoId, questaoId) e retorna string. Se não fornecida, usa crypto.randomUUID().
 * @returns { success: boolean; error?: string; alreadyExists?: boolean }
 */
export async function criarCadernoComIdFixo(
  userId: string,
  cadernoId: string,
  nome: string,
  questoesIds: string[],
  linkIdFn?: (cadernoId: string, questaoId: string) => string
): Promise<{ success: boolean; error?: string; alreadyExists?: boolean }> {
  if (!nome.trim()) return { success: false, error: 'O nome do caderno é obrigatório.' };
  if (questoesIds.length === 0) return { success: false, error: 'Selecione pelo menos uma questão.' };

  try {
    const db = await getDb();
    const agora = nowIso();

    // Tenta inserir o caderno. Se já existe (mesmo isdeleted=true), trata como "já criado".
    const existingCaderno = await db.cadernos.findOne({ selector: { id: cadernoId } }).exec();
    if (existingCaderno) {
      return { success: true, alreadyExists: true };
    }

    const novoCaderno = {
      id: cadernoId,
      user_id: userId,
      nome: nome.trim(),
      descricao: null,
      pasta_id: null,
      created_at: agora,
      updated_at: agora,
      isdeleted: false
    };
    await db.cadernos.insert(novoCaderno);
    await enqueueOperation('create', 'cadernos', novoCaderno);

    // Insere os vínculos caderno_questoes com IDs determinísticos se linkIdFn fornecida
    for (let i = 0; i < questoesIds.length; i++) {
      const questaoId = questoesIds[i];
      const linkId = linkIdFn ? linkIdFn(cadernoId, questaoId) : crypto.randomUUID();
      const link = {
        id: linkId,
        caderno_id: cadernoId,
        questao_banco_id: questaoId,
        ordem: i,
        created_at: agora
      };
      await db.caderno_questoes.insert(link);
      await enqueueOperation('create', 'caderno_questoes', link);
    }
    return { success: true, alreadyExists: false };
  } catch (e: any) {
    // Se o erro for de chave duplicada (race condition), trata como já existente
    if (e?.name === 'RxDBError' && e?.message?.includes('conflict') || e?.message?.includes('duplicate') || e?.message?.includes('primary')) {
      return { success: true, alreadyExists: true };
    }
    return { success: false, error: e?.message || 'Erro ao criar caderno com ID fixo.' };
  }
}

export async function atualizarCaderno(userId: string, id: string, dados: { nome: string; pasta_id: string | null }): Promise<{ success: boolean; error?: string }> {
  try {
    const db = await getDb();
    const doc = await db.cadernos.findOne({ selector: { id } }).exec();
    if (!doc || doc.get('user_id') !== userId) return { success: false, error: 'Caderno não encontrado.' };
    const agora = nowIso();
    const patch = { nome: dados.nome.trim(), pasta_id: dados.pasta_id === 'sem-pasta' ? null : dados.pasta_id, updated_at: agora };
    await doc.patch(patch);
    await enqueueOperation('update', 'cadernos', { id, ...patch });
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Erro ao atualizar caderno.' };
  }
}

export async function excluirCaderno(userId: string, id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const db = await getDb();
    const doc = await db.cadernos.findOne({ selector: { id } }).exec();
    if (!doc || doc.get('user_id') !== userId) return { success: false, error: 'Caderno não encontrado.' };
    const agora = nowIso();
    
    // Soft delete no caderno
    await doc.patch({ isdeleted: true, updated_at: agora });
    await enqueueOperation('update', 'cadernos', { id, isdeleted: true, updated_at: agora });

    // Remove os vínculos das questões (hard delete)
    const links = await db.caderno_questoes.find({ selector: { caderno_id: id } }).exec();
    for (const link of links) {
      await link.remove();
      await enqueueOperation('delete', 'caderno_questoes', { id: link.get('id') });
    }
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Erro ao excluir caderno.' };
  }
}

export async function getQuestoesDoCaderno(cadernoId: string): Promise<{ success: boolean; data?: QuestaoBanco[]; error?: string }> {
  try {
    const db = await getDb();
    const links = await db.caderno_questoes.find({ selector: { caderno_id: cadernoId } }).exec();
    // Create a map of questao_banco_id -> ordem
    const ordemMap = new Map<string, number>();
    for (const link of links) {
      ordemMap.set(link.get('questao_banco_id'), link.get('ordem') ?? 0);
    }
    const ids = links.map(l => l.get('questao_banco_id'));
    if (ids.length === 0) return { success: true, data: [] };

    // Completa o cache local com as questões que faltam (ex.: caderno criado
    // em outro aparelho). Offline, segue com o que existir.
    await garantirQuestoesLocais(ids);

    // findByIds usa a chave primária (rápido); find({ id: { $in } }) varre a coleção.
    const mapa: Map<string, any> = await db.banco_questoes.findByIds(ids).exec();
    const questoes = Array.from(mapa.values()).filter((d: any) => !d.get('isdeleted'));
    const data = questoes.map((d: any) => {
      const q = d.toJSON() as QuestaoBanco;
      // Add numero from ordem and area alias for disciplina
      return {
        ...q,
        numero: ordemMap.get(q.id) ?? 0,
        area: q.disciplina,
      };
    });
    // Sort by numero (ordem)
    data.sort((a, b) => (a.numero || 0) - (b.numero || 0));
    return { success: true, data };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Erro ao buscar questões.' };
  }
}

export async function removerQuestaoDoCaderno(cadernoId: string, questaoId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const db = await getDb();
    const link = await db.caderno_questoes.findOne({ selector: { caderno_id: cadernoId, questao_banco_id: questaoId } }).exec();
    if (!link) return { success: false, error: 'Questão não encontrada neste caderno.' };
    await link.remove();
    await enqueueOperation('delete', 'caderno_questoes', { id: link.get('id') });
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Erro ao remover questão.' };
  }
}

// NOVA FUNÇÃO: Adicionar novas questões a um caderno que já existe
/** Ids das questões que já estão no caderno (leitura só dos vínculos, sem baixar nada). */
export async function getIdsQuestoesDoCaderno(cadernoId: string): Promise<string[]> {
  try {
    const db = await getDb();
    const links = await db.caderno_questoes.find({ selector: { caderno_id: cadernoId } }).exec();
    return links.map((l: any) => String(l.get('questao_banco_id')));
  } catch (e) {
    console.warn('[cadernoService] Erro ao ler vínculos do caderno:', e);
    return [];
  }
}

export async function adicionarQuestoesAoCaderno(cadernoId: string, questoesIds: string[]): Promise<{ success: boolean; error?: string }> {
  try {
    const db = await getDb();
    const agora = nowIso();

    // As questões precisam estar no aparelho para o caderno funcionar offline.
    await garantirQuestoesLocais(questoesIds);

    // Busca a última ordem para continuar a numeração
    const existentes = await db.caderno_questoes.find({ selector: { caderno_id: cadernoId } }).exec();
    let maxOrdem = -1;
    for (const e of existentes) {
      const o = e.get('ordem');
      if (o > maxOrdem) maxOrdem = o;
    }

    // Em lote (antes: insert + enqueueOperation um a um — quadrático na fila)
    const links = questoesIds.map((qid, i) => ({
      id: crypto.randomUUID(), caderno_id: cadernoId, questao_banco_id: qid, ordem: maxOrdem + 1 + i, created_at: agora,
    }));
    const LOTE = 200;
    const gravados: typeof links = [];
    for (let i = 0; i < links.length; i += LOTE) {
      const chunk = links.slice(i, i + LOTE);
      const res = await db.caderno_questoes.bulkInsert(chunk);
      const comErro = new Set((res.error || []).map((e: any) => String(e.documentId)));
      for (const l of chunk) if (!comErro.has(l.id)) gravados.push(l);
    }
    await enqueueCreatesEmLote('caderno_questoes', gravados);
    return { success: true };
  } catch (e: any) {
    console.error('[cadernoService] Erro ao adicionar questões:', e);
    return { success: false, error: e?.message || 'Erro ao adicionar questões.' };
  }
}

export async function getUltimoResultadoCaderno(cadernoId: string, userId: string): Promise<{ success: boolean; data?: CadernoResultado; error?: string }> {
  try {
    const db = await getDb();
    const docs = await db.caderno_resultados.find({
      selector: { caderno_id: cadernoId, user_id: userId },
      sort: [{ created_at: 'desc' }],
      limit: 1
    }).exec();
    if (docs.length === 0) return { success: true, data: undefined };
    const data = docs[0].toJSON() as CadernoResultado;
    return { success: true, data };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Erro ao buscar resultado.' };
  }
}

export async function getTentativasDoCaderno(cadernoId: string, userId: string): Promise<{ success: boolean; data?: CadernoTentativa[]; error?: string }> {
  try {
    const db = await getDb();
    const docs = await db.caderno_resultados.find({
      selector: { caderno_id: cadernoId, user_id: userId },
      sort: [{ created_at: 'desc' }]
    }).exec();
    const data = docs.map((d: any) => d.toJSON() as CadernoTentativa);
    return { success: true, data };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Erro ao buscar tentativas.' };
  }
}

export interface ProgressoCaderno {
  /** Última resposta de cada questão (chave = id da questão). */
  respostas: Record<string, string>;
  acertos: number;
  erros: number;
  nao_respondidas: number;
  tempo_segundos: number;
  porcentagem: number;
}

/**
 * Progresso do caderno calculado pelas tentativas salvas a cada resposta:
 * vale a última resposta de cada questão, dada depois que o caderno foi criado.
 * Assim, práticas antigas (que não geraram resumo) também aparecem.
 */
export async function getProgressoCaderno(
  userId: string,
  questoes: { id: string }[],
  desde: string,
): Promise<ProgressoCaderno> {
  const ids = new Set(questoes.map((q) => String(q.id)));
  const db = await getDb();
  const docs = await db.banco_tentativas.find({ selector: { user_id: userId, isdeleted: false } }).exec();
  const inicio = Date.parse(desde) || 0;
  const ultimas = new Map<string, any>();
  for (const d of docs) {
    const t: any = d.toJSON();
    if (!t.resposta || !ids.has(t.questao_banco_id) || (Date.parse(t.created_at) || 0) < inicio) continue;
    const atual = ultimas.get(t.questao_banco_id);
    if (!atual || Date.parse(t.created_at) >= Date.parse(atual.created_at)) ultimas.set(t.questao_banco_id, t);
  }
  const respostas: Record<string, string> = {};
  let acertos = 0;
  let tempo = 0;
  for (const [id, t] of ultimas) {
    respostas[id] = String(t.resposta).toUpperCase();
    if (t.acertou) acertos++;
    tempo += t.tempo_segundos || 0;
  }
  return {
    respostas,
    acertos,
    erros: ultimas.size - acertos,
    nao_respondidas: ids.size - ultimas.size,
    tempo_segundos: tempo,
    porcentagem: ids.size ? Math.round((acertos / ids.size) * 100) : 0,
  };
}

/** Guarda o resumo de uma sessão de prática do caderno (lista "Últimas tentativas"). */
export async function salvarResultadoCaderno(
  dados: Omit<CadernoResultado, 'id' | 'created_at'>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const db = await getDb();
    const resultado = { ...dados, id: crypto.randomUUID(), created_at: nowIso() };
    await db.caderno_resultados.insert(resultado);
    await enqueueOperation('create', 'caderno_resultados', resultado);
    return { success: true };
  } catch (e: any) {
    console.error('[cadernoService] Erro ao salvar resultado:', e);
    return { success: false, error: e?.message || 'Erro ao salvar resultado.' };
  }
}
