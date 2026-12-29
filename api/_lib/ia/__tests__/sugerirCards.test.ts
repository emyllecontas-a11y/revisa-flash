// Sem rede: auth, cota e fetch são falsos.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const cota = vi.hoisted(() => ({
  reservar: vi.fn(async (_id: string, _n: number) => true),
  concluir: vi.fn(async () => {}),
}));
vi.mock("../../auth.js", () => ({ extrairUsuarioReq: async () => "u-cards" }));
vi.mock("../cotas.js", () => ({ reservarCota: cota.reservar, concluirCota: cota.concluir }));

import handler from "../../../conceitos.js";
import { lerSugestoes, montarPedido } from "../conectar.js";
import { resetarEstadoProvedoresParaTestes } from "../executar.js";

function chamar(body: unknown) {
  const res = {
    codigo: 0,
    corpo: undefined as any,
    status(c: number) { this.codigo = c; return this; },
    json(v: unknown) { this.corpo = v; return this; },
  };
  return handler({ method: "POST", body, headers: {} } as any, res as any).then(() => res);
}

const ficha = "Losartana bloqueia o receptor AT1";
const corpo = { tarefa: "sugerir_cards", nota: { texto: ficha }, conceito: "Losartana", frentes: [], aceitos: ["cloudflare"] };
const saida = (cards: unknown) => JSON.stringify({ cards });
const um = { frente: "O que a losartana bloqueia?", verso: "O receptor AT1." };
let buscar: ReturnType<typeof vi.fn>;

beforeEach(() => {
  cota.reservar.mockClear();
  cota.reservar.mockResolvedValue(true);
  cota.concluir.mockClear();
  resetarEstadoProvedoresParaTestes();
  buscar = vi.fn(async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ result: { response: saida([um]) } }) }));
  vi.stubGlobal("fetch", buscar);
  vi.stubEnv("CLERK_SECRET_KEY", "teste");
  vi.stubEnv("IA_GATEWAY", "ligado");
  vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "conta");
  vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("sugerir_cards", () => {
  it("devolve a sugestão e reserva 20 por dia", async () => {
    expect((await chamar(corpo)).corpo).toEqual({ resultado: [um] });
    expect(cota.reservar).toHaveBeenCalledWith("cards:u-cards", 50);
  });

  it("limite de cards: nada é enviado e o limite geral é devolvido", async () => {
    cota.reservar.mockImplementation(async (id: string) => !id.startsWith("cards:"));
    expect((await chamar(corpo)).corpo).toEqual({ erro: "limite-cards" });
    expect(buscar).not.toHaveBeenCalled();
    expect(cota.concluir).toHaveBeenCalledWith("conectar:u-cards", 25, 0);
  });

  it("limita o que entra", () => {
    expect(montarPedido({ ...corpo, nota: { texto: "a".repeat(1501) } })).toBeNull();
    expect(montarPedido({ ...corpo, frentes: Array(11).fill("x") })).toBeNull();
    expect(montarPedido({ ...corpo, frentes: ["x".repeat(61)] })).toBeNull();
  });

  it("resposta inválida é descartada inteira", () => {
    expect(lerSugestoes("não é json", ficha)).toBeNull();
    expect(lerSugestoes(saida(Array(4).fill(um)), ficha)).toBeNull();
    expect(lerSugestoes(saida([um, { frente: "", verso: "x" }]), ficha)).toBeNull();
    expect(lerSugestoes(saida([{ frente: "p", verso: "x".repeat(401) }]), ficha)).toBeNull();
  });

  it("card com número que não está na anotação é descartado", () => {
    const inventado = { frente: "Qual a dose?", verso: "50 mg" };
    expect(lerSugestoes(saida([um, inventado]), ficha)).toEqual([um]);
  });
});
