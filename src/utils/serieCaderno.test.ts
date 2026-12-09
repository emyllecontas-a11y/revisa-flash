import { describe, it, expect } from "vitest";
import { chaveDe } from "@/utils/filtroBanco";
import {
  SERIE_INICIAL,
  nomeBase,
  registrarNaSerie,
  reiniciarSerie,
  sortearParaCaderno,
  sugerirNome,
} from "@/utils/serieCaderno";

const ativa = { ...SERIE_INICIAL, ativa: true };
const banco = (todas: string[]) => async (f: { excluirIds?: string[] }, n: number) => ({
  success: true as const,
  ids: todas.filter((id) => !f.excluirIds?.includes(id)).slice(0, n),
});

describe("nomes", () => {
  it("usa a disciplina quando só há uma", () => {
    expect(nomeBase([chaveDe(["SUS", "A"]), chaveDe(["SUS", "B"])])).toBe("Caderno SUS");
    expect(nomeBase([chaveDe(["SUS"]), chaveDe(["Odontologia"])])).toBe("Caderno");
    expect(nomeBase([])).toBe("Caderno");
  });
  it("numera a série a partir dos cadernos que já existem", () => {
    expect(sugerirNome("Caderno SUS", ativa, [])).toBe("Caderno SUS 1");
    expect(sugerirNome("Caderno SUS", ativa, ["Caderno SUS 4"])).toBe("Caderno SUS 5");
    expect(sugerirNome("Caderno SUS", SERIE_INICIAL, [])).toBe("Caderno SUS");
  });
  it("continua o nome editado pela pessoa, sem somar ano", () => {
    const s = registrarNaSerie(ativa, { base: "Caderno SUS", nome: "Revisão 1", ids: [] });
    expect(sugerirNome("Caderno SUS", s, [])).toBe("Revisão 2");
    const ano = registrarNaSerie(ativa, { base: "Caderno", nome: "Prova 2026", ids: [] });
    expect(sugerirNome("Caderno", ano, [])).toBe("Prova 2026 2");
  });
});

describe("série sem repetir", () => {
  const sortear = banco(["1", "2", "3", "4", "5"]);
  it("não repete, avisa quando sobra menos e quando acaba", async () => {
    let serie = ativa;
    const tipos: string[] = [];
    const usadas: string[] = [];
    for (let i = 0; i < 4; i++) {
      const r = await sortearParaCaderno(sortear, {}, 2, serie.usados);
      tipos.push(r.tipo);
      if (r.tipo === "ok" || r.tipo === "parcial") {
        usadas.push(...r.ids);
        serie = registrarNaSerie(serie, { base: "C", nome: `C ${i + 1}`, ids: r.ids });
      }
    }
    expect(tipos).toEqual(["ok", "ok", "parcial", "esgotado"]);
    expect(usadas).toEqual(["1", "2", "3", "4", "5"]);
    expect(reiniciarSerie(serie).usados).toEqual([]);
  });
  it("soma as ocultas (já feitas) com as usadas na série", async () => {
    const r = await sortearParaCaderno(sortear, { excluirIds: ["1"] }, 2, ["2"]);
    expect(r).toEqual({ tipo: "ok", ids: ["3", "4"] });
  });
  it("repassa o erro do servidor", async () => {
    const r = await sortearParaCaderno(
      async () => ({ success: false as const, error: "sem internet" }),
      {},
      2,
      [],
    );
    expect(r).toEqual({ tipo: "erro", mensagem: "sem internet" });
  });
});
