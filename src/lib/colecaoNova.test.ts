import { describe, expect, it } from "vitest";
import { idDaColecaoNova } from "./colecaoNova";

const antigas = [
  { id: "a", name: "Cardio" },
  { id: "b", name: "SUS" },
];
const antes = new Set(["a", "b"]);

describe("coleção recém-criada", () => {
  it("escolhe a nova, em qualquer posição da lista", () => {
    const nova = { id: "n", name: "Farmaco" };
    expect(idDaColecaoNova(antes, " Farmaco ", [nova, ...antigas])).toBe("n");
    expect(idDaColecaoNova(antes, "Farmaco", [...antigas, nova])).toBe("n");
  });

  it("não escolhe uma antiga com o mesmo nome", () => {
    expect(idDaColecaoNova(antes, "SUS", antigas)).toBeNull();
    expect(idDaColecaoNova(antes, "SUS", [...antigas, { id: "n", name: "SUS" }])).toBe("n");
  });

  it("espera enquanto a lista não atualiza", () => {
    expect(idDaColecaoNova(antes, "Farmaco", antigas)).toBeNull();
  });
});
