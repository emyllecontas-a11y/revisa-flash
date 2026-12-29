import { describe, expect, it } from "vitest";
import { lerRico, montarPedidoRico } from "../entenderRico.js";

describe("entender_rico", () => {
  it("recusa frase vazia ou longa", () => {
    expect(montarPedidoRico("", {})).toBeNull();
    expect(montarPedidoRico("a".repeat(401), {})).toBeNull();
  });

  it("só envia campos conhecidos, dentro do limite", () => {
    const p = montarPedidoRico("oi", { tipo: "nota", nota_id: "segredo", texto: "segredo" })!;
    expect(p.mensagem).not.toContain("segredo");
    const q = montarPedidoRico("oi", { tipo: "aula", trecho_atual: "x".repeat(900) })!;
    expect(q.contexto.trecho_atual).toHaveLength(400);
  });

  it("troca intenção desconhecida por sem_acao", () => {
    expect(lerRico('{"intencao":"apagar_tudo"}', "")?.intencao).toBe("sem_acao");
    expect(lerRico("não é json", "")).toBeNull();
  });

  it("aceita as intenções da V3", () => {
    for (const i of ["motivo_erro", "criar_nota_conceito", "abrir_nota_existente", "ligar_notas"]) {
      expect(lerRico(`{"intencao":"${i}"}`, "")?.intencao).toBe(i);
    }
  });

  it("descarta conceito inventado", () => {
    const resposta = '{"intencao":"pesquisar_depois","conceito":"Hipertensão"}';
    expect(lerRico(resposta, "pesquisar hipertensao")?.conceito).toBe("Hipertensão");
    expect(lerRico(resposta, "pesquisar isso")?.conceito).toBeNull();
  });
});
