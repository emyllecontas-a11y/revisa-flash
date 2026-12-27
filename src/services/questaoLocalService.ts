// src/services/questaoLocalService.ts
// Encontra a questão completa (enunciado, alternativas, comentário) a partir do id
// guardado num erro ou numa favorita. Procura no Banco e nas listas de Fixação.

import { getDb } from '@/lib/db';
import { garantirQuestoesLocais } from '@/services/bancoQuestoesRemoto';

export interface AlternativaCompleta {
  letra: string;
  texto: string;
  correta?: boolean;
  sublinhados?: { inicio: number; fim: number }[] | null;
  negritos?: { inicio: number; fim: number }[] | null;
  italicos?: { inicio: number; fim: number }[] | null;
}

export interface QuestaoCompleta {
  /** Só preenchido para questões do Banco (usado nos comentários). */
  bancoId: string | null;
  enunciado: string;
  tipo: 'multipla_escolha' | 'certo_errado';
  alternativas: AlternativaCompleta[];
  correta: string | null;
  comentario: string | null;
  imagemUrl: string | null;
  area: string | null;
  banca: string | null;
  ano: string | number | null;
}

export function alternativasDaQuestao(
  tipo: string | null | undefined,
  alternativas: any[] | null | undefined,
): AlternativaCompleta[] {
  if (tipo === 'certo_errado') return [{ letra: 'C', texto: 'Certo' }, { letra: 'E', texto: 'Errado' }];
  return (alternativas ?? []).map((a) => ({ ...a, letra: String(a.letra).toUpperCase() }));
}

function corretaDe(q: any, tipo: string): string | null {
  if (tipo === 'certo_errado') return q.gabarito_ce === true ? 'C' : q.gabarito_ce === false ? 'E' : null;
  const marcada = (q.alternativas ?? []).find((a: any) => a.correta)?.letra;
  const letra = q.gabarito_letra || marcada;
  return letra ? String(letra).toUpperCase() : null;
}

function normalizar(q: any, origem: 'banco' | 'lista'): QuestaoCompleta {
  const tipo = q.tipo_questao === 'certo_errado' || q.tipo === 'certo_errado' ? 'certo_errado' : 'multipla_escolha';
  return {
    bancoId: origem === 'banco' ? String(q.id) : null,
    enunciado: q.enunciado ?? '',
    tipo,
    alternativas: alternativasDaQuestao(tipo, q.alternativas),
    correta: corretaDe(q, tipo),
    comentario: (origem === 'banco' ? q.comentario : q.comentario_geral) ?? null,
    imagemUrl: q.imagem_url ?? null,
    area: (origem === 'banco' ? q.disciplina : q.area) ?? null,
    banca: q.banca ?? null,
    ano: q.ano ?? null,
  };
}

/**
 * @param id     id da questão (no Banco ou numa lista)
 * @param texto  enunciado, usado para achar registros antigos que não guardaram o id
 */
export async function buscarQuestaoLocal(
  id: string | null | undefined,
  texto?: string | null,
): Promise<QuestaoCompleta | null> {
  try {
    const db = await getDb();
    if (id) {
      const lista = await db.questoes_lista.findOne({ selector: { id } }).exec();
      if (lista) return normalizar(lista.toJSON(), 'lista');
      let banco = await db.banco_questoes.findOne({ selector: { id } }).exec();
      if (!banco) {
        await garantirQuestoesLocais([id]).catch(() => {});
        banco = await db.banco_questoes.findOne({ selector: { id } }).exec();
      }
      if (banco) return normalizar(banco.toJSON(), 'banco');
    }
    if (texto) {
      const lista = await db.questoes_lista.findOne({ selector: { enunciado: texto } }).exec();
      if (lista) return normalizar(lista.toJSON(), 'lista');
      const banco = await db.banco_questoes.findOne({ selector: { enunciado: texto } }).exec();
      if (banco) return normalizar(banco.toJSON(), 'banco');
    }
  } catch (e) {
    console.warn('[questaoLocalService] Não consegui abrir a questão:', e);
  }
  return null;
}
