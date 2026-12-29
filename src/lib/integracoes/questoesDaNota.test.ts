import { describe, expect, it } from "vitest";
import { ligacoesDeQuestao, questaoDeSimulado } from "./questoesDaNota";
import type { RefSalva } from "./tipos";

const ref = (extra: Partial<RefSalva>): RefSalva => ({
  id: "r1",
  user_id: "u",
  nota_id: "n",
  ref_tipo: "questao",
  ref_id: "q1",
  registro: "decisao",
  estado: "aceita",
  origem: "manual",
  hash_nota: null,
  created_at: "1",
  updated_at: "1",
  is_deleted: false,
  ...extra,
});

describe("questões ligadas à anotação", () => {
  it("mostra só as ligações ativas desta nota e desta conta", () => {
    const refs = [
      ref({}),
      ref({ id: "outra-conta", user_id: "x" }),
      ref({ id: "outra-nota", nota_id: "x" }),
      ref({ id: "card", ref_tipo: "card" }),
      ref({ id: "recusada", estado: "recusada" }),
      ref({ id: "desfeita", is_deleted: true }),
      ref({ id: "sugestao", registro: "sugestao", estado: "sugerida" }),
    ];
    expect(ligacoesDeQuestao("u", "n", refs).map((r) => r.id)).toEqual(["r1"]);
  });

  it("monta a questão de simulado de múltipla escolha e de certo/errado", () => {
    const multipla = questaoDeSimulado({
      enunciado: "E",
      alternativas: [
        { letra: "a", texto: "x" },
        { letra: "b", texto: "y", correta: true },
      ],
    });
    expect([multipla.tipo, multipla.correta]).toEqual(["multipla_escolha", "B"]);
    const ce = questaoDeSimulado({ enunciado: "E", alternativas: [], gabarito_ce: false });
    expect([ce.tipo, ce.correta, ce.alternativas.length]).toEqual(["certo_errado", "E", 2]);
  });
});
