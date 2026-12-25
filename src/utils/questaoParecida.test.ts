import { describe, expect, it } from "vitest";
import { mesmaQuestao, type QuestaoComparavel } from "./questaoParecida";

const base: QuestaoComparavel = {
  ano: 2015,
  tipo_questao: "multipla_escolha",
  enunciado: "<p>Texto de apoio.</p><p>Em “Temos a sensação de liberdade”, o verbo <u>Temos</u> é:</p>",
  alternativas: [{ texto: "transitivo direto" }, { texto: "de ligação" }],
};

describe("mesmaQuestao", () => {
  it("ignora formatação, texto de apoio e ordem das alternativas", () => {
    expect(
      mesmaQuestao(base, {
        ...base,
        enunciado: "Em \"Temos a sensação de liberdade\", o verbo Temos é:",
        alternativas: [{ texto: "<p>De ligação.</p>" }, { texto: "Transitivo direto." }],
      }),
    ).toBe(true);
  });

  it("mesmas alternativas com outro comando não é repetida", () => {
    expect(
      mesmaQuestao(base, { ...base, enunciado: "Na frase “Carlos apareceu na televisão”, o verbo é:" }),
    ).toBe(false);
  });

  it("anos diferentes não é repetida", () => {
    expect(mesmaQuestao(base, { ...base, ano: 2016 })).toBe(false);
  });
});
