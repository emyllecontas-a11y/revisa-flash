// Questões ligadas a uma anotação. Funções puras: só leem o que recebem.
import type { QuestaoCompleta } from "@/services/questaoLocalService";
import type { RefSalva } from "./tipos";

/** Ligações aceitas e ativas desta anotação, desta conta, na ordem em que foram feitas. */
export function ligacoesDeQuestao(userId: string, notaId: string, refs: RefSalva[]): RefSalva[] {
  return refs
    .filter((r) => r.user_id === userId && r.nota_id === notaId && r.ref_tipo === "questao")
    .filter((r) => r.registro === "decisao" && r.estado === "aceita" && !r.is_deleted)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

/** Questão de simulado no formato da janela de questão. */
export function questaoDeSimulado(q: any): QuestaoCompleta {
  const alternativas: any[] = q.alternativas ?? [];
  const certoErrado = !alternativas.length && typeof q.gabarito_ce === "boolean";
  const marcada = alternativas.find((a) => a.correta)?.letra;
  return {
    bancoId: null,
    enunciado: q.enunciado ?? "",
    tipo: certoErrado ? "certo_errado" : "multipla_escolha",
    alternativas: certoErrado
      ? [
          { letra: "C", texto: "Certo" },
          { letra: "E", texto: "Errado" },
        ]
      : alternativas.map((a) => ({ ...a, letra: String(a.letra).toUpperCase() })),
    correta: certoErrado
      ? q.gabarito_ce
        ? "C"
        : "E"
      : marcada
        ? String(marcada).toUpperCase()
        : null,
    comentario: q.comentario_geral ?? null,
    imagemUrl: q.imagem_url ?? null,
    area: q.area ?? null,
    banca: null,
    ano: null,
  };
}
