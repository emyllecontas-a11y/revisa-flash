// Grava o empurrão de uma disciplina e permite desfazer o último (guardado neste computador).
import { getDb } from '@/lib/db';
import { enqueueOperation } from '@/services/queueService';
import { upsertOccurrenceOverride } from '@/services/studyPlanService';
import { uid } from '@/utils/helpers';
import type { Empurrao } from '@/utils/empurrarDisciplina';

type Linha = Record<string, any>;
type Tabela = 'study_daily_lessons' | 'study_theme_timelines' | 'study_occurrences';
/** antes: só os campos alterados (null = a linha não existia). depois: o que foi gravado. */
type Mudanca = { tabela: Tabela; id: string; antes: Linha | null; depois: Linha };
export interface Registro {
  disciplina: string;
  quando: string;
  mudancas: Mudanca[];
}

const chave = (userId: string) => `rf_empurrao:${userId}`;

/** Usado quando o armazenamento do navegador está cheio: o "Desfazer" vale até fechar a página. */
const naMemoria = new Map<string, string>();

function guardarRegistro(userId: string, registro: Registro) {
  const texto = JSON.stringify(registro);
  try {
    localStorage.setItem(chave(userId), texto);
    naMemoria.delete(userId);
  } catch {
    naMemoria.set(userId, texto);
  }
}

export function ultimoEmpurrao(userId: string): Registro | null {
  try {
    const guardado = naMemoria.get(userId);
    if (guardado) return JSON.parse(guardado);
    return JSON.parse(localStorage.getItem(chave(userId)) ?? 'null');
  } catch {
    return null;
  }
}

async function achar(db: any, tabela: Tabela, selector: Linha) {
  // Com id, busca só pela chave primária e confere o dono depois: no RxDB 14.0.0 + Dexie,
  // juntar o id com outro campo no selector dá DataError do IDBKeyRange.
  if (selector.id) {
    const doc = await db[tabela].findOne(selector.id).exec();
    return doc && doc.toJSON().user_id === selector.user_id ? doc : null;
  }
  return db[tabela].findOne({ selector }).exec();
}

async function alterar(doc: any, tabela: Tabela, campos: Linha, tipo: 'create' | 'update' = 'update') {
  await doc.patch({ ...campos, updated_at: new Date().toISOString() });
  await enqueueOperation(tipo, tabela, doc.toJSON());
}

export async function aplicarEmpurrao(userId: string, plano: Empurrao): Promise<void> {
  const db: any = await getDb();
  const registro: Registro = { disciplina: plano.disciplina, quando: new Date().toISOString(), mudancas: [] };
  // Anota antes de cada gravação: se falhar no meio, dá para desfazer o que já foi.
  const anotar = (m: Mudanca) => {
    registro.mudancas.push(m);
    guardarRegistro(userId, registro);
  };
  const agora = new Date().toISOString();

  for (const p of plano.periodos) {
    const depois = { entries: p.entries, themes: p.themes, topic_ids: p.topic_ids, isDeleted: false };
    // Semana nova pode reaproveitar uma linha apagada (o banco não aceita duas com a mesma data)
    const doc = await achar(
      db,
      'study_theme_timelines',
      p.id ? { user_id: userId, id: p.id } : { user_id: userId, period_type: 'week', period_start: p.period_start },
    );
    if (doc) {
      const atual = doc.toJSON();
      anotar({
        tabela: 'study_theme_timelines',
        id: atual.id,
        antes: { entries: atual.entries ?? [], themes: atual.themes, topic_ids: atual.topic_ids ?? [], isDeleted: !!atual.isDeleted },
        depois,
      });
      await alterar(doc, 'study_theme_timelines', depois);
    } else {
      const linha = { id: uid(), user_id: userId, period_type: 'week', period_start: p.period_start, ...depois, created_at: agora, updated_at: agora };
      anotar({ tabela: 'study_theme_timelines', id: linha.id, antes: null, depois });
      await db.study_theme_timelines.insert(linha);
      await enqueueOperation('create', 'study_theme_timelines', linha);
    }
  }

  for (const aula of plano.aulas) {
    const doc = await achar(db, 'study_daily_lessons', { user_id: userId, id: aula.id });
    if (!doc) continue;
    anotar({ tabela: 'study_daily_lessons', id: aula.id, antes: { date: doc.toJSON().date }, depois: { date: aula.date } });
    await alterar(doc, 'study_daily_lessons', { date: aula.date });
  }

  for (const e of plano.pendentes) {
    const doc = await achar(db, 'study_occurrences', {
      user_id: userId,
      source_type: e.sourceType,
      source_id: e.sourceId,
      occurrence_date: e.date,
    });
    const antes = doc ? { isDeleted: !!doc.toJSON().isDeleted } : null;
    const gravada = await upsertOccurrenceOverride(userId, e, { is_deleted: true });
    anotar({ tabela: 'study_occurrences', id: gravada.id, antes, depois: { isDeleted: true } });
  }

  if (!registro.mudancas.length) throw new Error('Nenhum item do plano foi encontrado para mudar');
}

/** 'mudou' = o cronograma foi alterado depois; nada é desfeito. */
export async function desfazerEmpurrao(userId: string): Promise<'ok' | 'nada' | 'mudou'> {
  const registro = ultimoEmpurrao(userId);
  if (!registro) return 'nada';
  const db: any = await getDb();
  const docs: [Mudanca, any][] = [];
  for (const m of registro.mudancas) {
    const doc = await achar(db, m.tabela, { user_id: userId, id: m.id });
    if (!doc) continue;
    const atual = doc.toJSON();
    const igualAoGravado =
      m.tabela === 'study_daily_lessons'
        ? atual.date === m.depois.date
        : m.tabela === 'study_theme_timelines'
          ? (atual.entries ?? []).length === m.depois.entries.length
          : true;
    if (!igualAoGravado) return 'mudou';
    docs.push([m, doc]);
  }
  for (const [m, doc] of docs.reverse()) {
    // Ocorrência criada pelo empurrão volta a ficar visível; período criado é apagado
    const volta = m.antes ?? { isDeleted: m.tabela !== 'study_occurrences' };
    await alterar(doc, m.tabela, volta);
  }
  naMemoria.delete(userId);
  localStorage.removeItem(chave(userId));
  return 'ok';
}
