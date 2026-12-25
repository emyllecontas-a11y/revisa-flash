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

  it("usa a grafia que já está no banco", () => {
    expect(normalizarBanca("Avança SP")).toBe("AVANÇASP");
    expect(normalizarBanca("Tecnologia e Ciências- FUNDATEC")).toBe("FUNDATEC");
    expect(normalizarBanca("CEFETMINAS")).toBe("FCM - CEFETMINAS");
    expect(normalizarBanca("COPESE/UFT")).toBe("COPESE-UFT");
  });

  it("não mexe em banca desconhecida", () => {
    expect(normalizarBanca(" Instituto  Exemplo ")).toBe("Instituto Exemplo");
    expect(normalizarBanca("")).toBe("Não identificada");
  });
});
