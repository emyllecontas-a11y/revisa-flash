import { describe, it, expect } from "vitest";
import { nomeCurto } from "@/utils/nomeCurto";

describe("nomeCurto", () => {
  it("tira listas de exemplos entre parênteses", () => {
    expect(nomeCurto("Pontuação (Ponto, Vírgula, Travessão, Aspas, Parênteses, etc)")).toBe("Pontuação");
    expect(
      nomeCurto("Coerência. Coesão (Anáfora, Catáfora, Uso dos Conectores - Pronomes Relativos, Conjunções, etc)")
    ).toBe("Coerência. Coesão");
    expect(
      nomeCurto("Fonética (Fonemas, Dígrafos, Encontros Consonantais, Vocálicos). Separação Silábica")
    ).toBe("Fonética. Separação Silábica");
  });
  it("tira parêntese cortado por '...'", () => {
    expect(nomeCurto("Vícios de Linguagem (Pleonasmo, Ambiguidade, ...")).toBe("Vícios de Linguagem");
  });
  it("mantém parênteses curtos e úteis", () => {
    expect(nomeCurto("Língua Portuguesa (Português)")).toBe("Língua Portuguesa (Português)");
    expect(nomeCurto("Urgências e Emergências (RUE)")).toBe("Urgências e Emergências (RUE)");
    expect(nomeCurto("Da Competência e das Atribuições (arts. 15 a 19)")).toBe(
      "Da Competência e das Atribuições (arts. 15 a 19)"
    );
  });
  it("nunca devolve vazio", () => {
    expect(nomeCurto("(a, b)")).toBe("(a, b)");
  });
});
