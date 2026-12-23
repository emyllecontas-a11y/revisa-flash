import { describe, it, expect } from "vitest";
import { chaveDe } from "@/utils/filtroBanco";
import {
  embaralharIds,
  rotuloDoBloco,
  sortearMisto,
  temFiltroNoBloco,
  totalDoMisto,
  type BlocoMisto,
} from "@/utils/cadernoMisto";

const bloco = (rotulo: string, quantidade: number, disciplina: string): BlocoMisto => ({
  id: rotulo,
  rotulo,
  quantidade,
  filtros: { caminhos: [{ disciplina }] },
});

// Banco de mentira: respeita a disciplina e os ids excluídos, como o servidor.
const banco: Record<string, string[]> = {
  A: ["a1", "a2", "a3"],
  B: ["b1", "b2", "b3"],
};
const sortear = async (
  f: { caminhos?: { disciplina: string }[]; excluirIds?: string[] },
  n: number,
) => ({
  success: true as const,
  ids: banco[f.caminhos![0].disciplina].filter((id) => !f.excluirIds?.includes(id)).slice(0, n),
});

describe("sortearMisto", () => {
  it("junta as questões dos blocos na ordem dos blocos", async () => {
    const r = await sortearMisto(sortear, [bloco("A", 2, "A"), bloco("B", 2, "B")], []);
    expect(r).toEqual({ tipo: "ok", ids: ["a1", "a2", "b1", "b2"] });
  });

  it("não repete questão entre blocos e avisa o que faltou", async () => {
    const r = await sortearMisto(sortear, [bloco("A1", 2, "A"), bloco("A2", 2, "A")], []);
    expect(r).toEqual({
      tipo: "parcial",
      ids: ["a1", "a2", "a3"],
      faltas: [{ rotulo: "A2", pedidas: 2, obtidas: 1 }],
    });
  });

  it("deixa de fora as questões já usadas na série", async () => {
    const r = await sortearMisto(sortear, [bloco("A", 2, "A")], ["a1"]);
    expect(r).toEqual({ tipo: "ok", ids: ["a2", "a3"] });
  });

  it("avisa quando não sobrou nada", async () => {
    const r = await sortearMisto(sortear, [bloco("A", 2, "A")], ["a1", "a2", "a3"]);
    expect(r).toEqual({ tipo: "esgotado" });
  });

  it("para no primeiro erro do servidor", async () => {
    const falha = async () => ({ success: false as const, error: "sem rede" });
    const r = await sortearMisto(falha, [bloco("A", 2, "A")], []);
    expect(r).toEqual({ tipo: "erro", mensagem: "sem rede" });
  });
});

describe("apoio do caderno misto", () => {
  it("monta o rótulo e soma o total", () => {
    expect(rotuloDoBloco([chaveDe(["SUS", "Lei 8.142"])], { bancas: ["FGV "] })).toBe(
      "SUS › Lei 8.142 · FGV",
    );
    expect(totalDoMisto([bloco("A", 20, "A"), bloco("B", 20, "B")])).toBe(40);
  });

  it("só aceita bloco com algum filtro", () => {
    expect(temFiltroNoBloco([], {})).toBe(false);
    expect(temFiltroNoBloco([], { bancas: ["FGV"] })).toBe(true);
  });

  it("embaralha sem perder nem repetir ids", () => {
    const ids = ["1", "2", "3", "4"];
    const saida = embaralharIds(ids, () => 0);
    expect(saida).not.toEqual(ids);
    expect([...saida].sort()).toEqual(ids);
    expect(ids).toEqual(["1", "2", "3", "4"]);
  });
});
