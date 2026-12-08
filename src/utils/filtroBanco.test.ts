// src/utils/filtroBanco.test.ts
import { describe, it, expect } from "vitest";
import type { NoFiltro } from "@/utils/montarArvoreFiltro";
import {
  alternarItem,
  alternarNaLista,
  caminhosDaSelecao,
  chaveDe,
  filtrarArvorePorTexto,
  mapaDeEstados,
  quantidadeValida,
  rotuloDaChave,
} from "@/utils/filtroBanco";

const no = (nome: string, qtd: number, filhos: NoFiltro[] = []): NoFiltro => ({
  nome,
  qtd,
  filhos,
});

const arvore: NoFiltro[] = [
  no("SUS", 30, [
    no("Lei 8.080", 20, [no("Princípios", 12), no("Organização", 8)]),
    no("Lei 8.142", 10, [no("Conselhos", 10)]),
  ]),
  no("Língua Portuguesa (Português)", 5, [no("Crase", 5, [no("Uso da crase ", 5)])]),
];

const S = (...chaves: string[][]) => new Set(chaves.map(chaveDe));
const estado = (sel: Set<string>, ...partes: string[]) =>
  mapaDeEstados(arvore, sel).get(chaveDe(partes));

describe("mapaDeEstados", () => {
  it("sem escolhas, tudo é 'nenhum'", () => {
    expect(estado(new Set(), "SUS")).toBe("nenhum");
  });
  it("marcar a disciplina marca tudo que está dentro", () => {
    const sel = S(["SUS"]);
    expect(estado(sel, "SUS")).toBe("todos");
    expect(estado(sel, "SUS", "Lei 8.080")).toBe("todos");
    expect(estado(sel, "SUS", "Lei 8.080", "Princípios")).toBe("todos");
    expect(estado(sel, "Língua Portuguesa (Português)")).toBe("nenhum");
  });
  it("marcar só um filho deixa o pai 'parcial'", () => {
    const sel = S(["SUS", "Lei 8.080", "Princípios"]);
    expect(estado(sel, "SUS", "Lei 8.080")).toBe("parcial");
    expect(estado(sel, "SUS")).toBe("parcial");
    expect(estado(sel, "SUS", "Lei 8.142")).toBe("nenhum");
  });
});

describe("alternarItem", () => {
  it("marcar um item e depois desmarcar volta ao vazio", () => {
    const a = alternarItem(arvore, new Set(), ["SUS", "Lei 8.142"]);
    expect(Array.from(a)).toEqual([chaveDe(["SUS", "Lei 8.142"])]);
    expect(alternarItem(arvore, a, ["SUS", "Lei 8.142"]).size).toBe(0);
  });

  it("marcar todos os filhos junta tudo na chave do pai", () => {
    let sel = alternarItem(arvore, new Set(), ["SUS", "Lei 8.080", "Princípios"]);
    sel = alternarItem(arvore, sel, ["SUS", "Lei 8.080", "Organização"]);
    expect(Array.from(sel)).toEqual([chaveDe(["SUS", "Lei 8.080"])]);
    sel = alternarItem(arvore, sel, ["SUS", "Lei 8.142", "Conselhos"]);
    expect(Array.from(sel)).toEqual([chaveDe(["SUS"])]);
  });

  it("marcar o pai apaga as escolhas que estavam dentro dele", () => {
    let sel = alternarItem(arvore, new Set(), ["SUS", "Lei 8.080", "Princípios"]);
    sel = alternarItem(arvore, sel, ["SUS"]);
    expect(Array.from(sel)).toEqual([chaveDe(["SUS"])]);
  });

  it("clicar num item 'parcial' marca ele inteiro", () => {
    let sel = alternarItem(arvore, new Set(), ["SUS", "Lei 8.080", "Princípios"]);
    sel = alternarItem(arvore, sel, ["SUS", "Lei 8.080"]);
    expect(Array.from(sel)).toEqual([chaveDe(["SUS", "Lei 8.080"])]);
  });

  it("desmarcar um filho de um pai marcado mantém só os irmãos", () => {
    const sel = alternarItem(arvore, S(["SUS"]), ["SUS", "Lei 8.080", "Princípios"]);
    expect(estado(sel, "SUS", "Lei 8.080", "Princípios")).toBe("nenhum");
    expect(estado(sel, "SUS", "Lei 8.080", "Organização")).toBe("todos");
    expect(estado(sel, "SUS", "Lei 8.142")).toBe("todos");
    expect(estado(sel, "SUS")).toBe("parcial");
    expect(sel.has(chaveDe(["SUS"]))).toBe(false);
  });

  it("desmarcar tudo de um item 'parcial'/'todos' limpa os filhos", () => {
    let sel = alternarItem(arvore, new Set(), ["SUS", "Lei 8.080", "Princípios"]);
    sel = alternarItem(arvore, sel, ["SUS", "Lei 8.142"]);
    // SUS está parcial; clicar em Lei 8.080 (parcial) marca; clicar de novo desmarca
    sel = alternarItem(arvore, sel, ["SUS", "Lei 8.080"]);
    expect(estado(sel, "SUS")).toBe("todos");
    sel = alternarItem(arvore, sel, ["SUS"]);
    expect(sel.size).toBe(0);
  });

  it("não altera o conjunto recebido", () => {
    const original = S(["SUS"]);
    alternarItem(arvore, original, ["SUS"]);
    expect(original.size).toBe(1);
  });

  it("nomes com espaço no fim são mantidos exatamente", () => {
    const sel = alternarItem(arvore, new Set(), [
      "Língua Portuguesa (Português)",
      "Crase",
      "Uso da crase ",
    ]);
    // único filho em cada nível: sobe até a disciplina
    expect(Array.from(sel)).toEqual([chaveDe(["Língua Portuguesa (Português)"])]);
  });
});

describe("caminhosDaSelecao", () => {
  it("troca matéria→assunto e assunto→subassunto (nomes das colunas do banco)", () => {
    const c = caminhosDaSelecao(
      S(["SUS"], ["Língua Portuguesa (Português)", "Crase"], ["SUS", "Lei 8.142", "Conselhos"]),
    );
    expect(c).toEqual([
      { disciplina: "SUS", assunto: null, subassunto: null },
      { disciplina: "Língua Portuguesa (Português)", assunto: "Crase", subassunto: null },
      { disciplina: "SUS", assunto: "Lei 8.142", subassunto: "Conselhos" },
    ]);
  });
  it("sem escolhas devolve lista vazia", () => {
    expect(caminhosDaSelecao([])).toEqual([]);
  });
});

describe("pequenos ajudantes", () => {
  it("rotuloDaChave", () => {
    expect(rotuloDaChave(chaveDe(["SUS", "Lei 8.142 "]))).toBe("SUS › Lei 8.142");
  });
  it("alternarNaLista", () => {
    expect(alternarNaLista(["FGV"], "Cebraspe")).toEqual(["FGV", "Cebraspe"]);
    expect(alternarNaLista(["FGV", "Cebraspe"], "FGV")).toEqual(["Cebraspe"]);
  });
  it("quantidadeValida limita ao total e recusa texto ruim", () => {
    expect(quantidadeValida("20", 100)).toBe(20);
    expect(quantidadeValida("500", 37)).toBe(37);
    expect(quantidadeValida("0", 37)).toBeNull();
    expect(quantidadeValida("abc", 37)).toBeNull();
    expect(quantidadeValida("5", 0)).toBeNull();
  });
});

describe("filtrarArvorePorTexto", () => {
  it("sem texto devolve a árvore inteira", () => {
    expect(filtrarArvorePorTexto(arvore, "  ")).toBe(arvore);
  });
  it("ignora acento e maiúscula e mantém os pais do que combinou", () => {
    const r = filtrarArvorePorTexto(arvore, "PRINCIPIOS");
    expect(r.map((d) => d.nome)).toEqual(["SUS"]);
    expect(r[0].filhos.map((m) => m.nome)).toEqual(["Lei 8.080"]);
    expect(r[0].filhos[0].filhos.map((a) => a.nome)).toEqual(["Princípios"]);
  });
  it("se o nome de um item combina, ele vem com tudo que tem dentro", () => {
    const r = filtrarArvorePorTexto(arvore, "8.142");
    expect(r[0].filhos).toHaveLength(1);
    expect(r[0].filhos[0].filhos.map((a) => a.nome)).toEqual(["Conselhos"]);
  });
  it("sem resultado devolve lista vazia", () => {
    expect(filtrarArvorePorTexto(arvore, "xyz")).toEqual([]);
  });
});
