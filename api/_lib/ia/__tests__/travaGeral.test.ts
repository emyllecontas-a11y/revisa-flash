import { afterEach, describe, expect, it, vi } from "vitest";

const executarIa = vi.hoisted(() => vi.fn(async () => ({ sucesso: true, texto: "ok" })));
vi.mock("../executar.js", () => ({ executarIa }));
vi.mock("../cotas.js", () => ({ reservarCota: async () => true }));
vi.mock("../../auth.js", () => ({ extrairUsuarioReq: async () => "u1" }));

import perguntar from "../../../perguntar.js";
import pontuar from "../../../pontuar.js";
import entender from "../../../entender.js";

const corpo = { assunto: "Rim", pergunta: "O que filtra?", anotacoes: [{ numero: 1, dia: "2026-01-01", texto: "néfron" }], texto: "o rim filtra", frase: "o que tenho hoje" };

async function chamar(handler: typeof pontuar) {
  const res = { codigo: 0, status(c: number) { this.codigo = c; return this; }, json() { return this; } };
  await handler({ method: "POST", body: corpo, headers: {} } as never, res as never);
  return res.codigo;
}

describe("IA_GATEWAY em perguntar, pontuar e entender", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    executarIa.mockClear();
  });

  it("desligado: recusa sem chamar a IA", async () => {
    vi.stubEnv("CLERK_SECRET_KEY", "teste");
    vi.stubEnv("IA_GATEWAY", "desligado");
    expect(await chamar(perguntar)).toBe(503);
    expect(await chamar(pontuar)).toBe(503);
    expect(await chamar(entender)).toBe(503);
    expect(executarIa).not.toHaveBeenCalled();
  });

  it("sem a variável: continua funcionando", async () => {
    vi.stubEnv("CLERK_SECRET_KEY", "teste");
    vi.stubEnv("IA_GATEWAY", "");
    expect(await chamar(perguntar)).toBe(200);
    expect(await chamar(pontuar)).toBe(200);
    expect(await chamar(entender)).toBe(200);
  });
});
