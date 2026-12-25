import { describe, expect, it } from "vitest";
import { normalizarBanca } from "./normalizarBanca";

describe("normalizarBanca", () => {
  it("junta as formas de escrever a mesma banca", () => {
    for (const nome of ["Quadrix", "Instituto Quadrix", "INSTITUTO QUADRIX - Quadrix"]) {
      expect(normalizarBanca(nome)).toBe("QUADRIX");
    }
    expect(normalizarBanca("Fundação Getúlio Vargas (FGV)")).toBe("FGV");
    expect(normalizarBanca("CESPE")).toBe("CEBRASPE (CESPE)");
    expect(normalizarBanca("AOCP")).toBe("Instituto AOCP");
    expect(normalizarBanca("CONSULPLAN")).toBe("Instituto Consulplan");
    expect(normalizarBanca("Instituto CONSULPAM")).toBe("Instituto CONSULPAM");
  });

  it("não mexe em banca desconhecida", () => {
    expect(normalizarBanca(" Instituto  Exemplo ")).toBe("Instituto Exemplo");
    expect(normalizarBanca("")).toBe("Não identificada");
  });
});
