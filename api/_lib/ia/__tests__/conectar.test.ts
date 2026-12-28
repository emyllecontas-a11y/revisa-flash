// api/_lib/ia/__tests__/conectar.test.ts — sem rede: auth, cota e fetch são falsos.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const usuario = vi.hoisted(() => ({ id: "u1" as string | null }));
const cota = vi.hoisted(() => ({
  reservar: vi.fn(async (_id: string, _n: number) => true),
  concluir: vi.fn(async () => {}),
}));
vi.mock("../../auth.js", () => ({ extrairUsuarioReq: async () => usuario.id }));
vi.mock("../cotas.js", () => ({ reservarCota: cota.reservar, concluirCota: cota.concluir }));

import handler from "../../../conceitos.js";
import { lerComplementos, lerConceitos, lerRelacoes, montarPedido, rotasDeNotas } from "../conectar.js";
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

const respostaDaIa = (texto: string) =>
  ({ ok: true, status: 200, text: async () => JSON.stringify({ result: { response: texto } }) });

const pedido = { tarefa: "conceitos", nota: { texto: "Losartana bloqueia o receptor AT1" }, aceitos: ["cloudflare"] };
let buscar: ReturnType<typeof vi.fn>;

beforeEach(() => {
  usuario.id = "u1";
  cota.reservar.mockClear();
  cota.reservar.mockResolvedValue(true);
  cota.concluir.mockClear();
  resetarEstadoProvedoresParaTestes();
  buscar = vi.fn(async () => respostaDaIa('{"conceitos":[{"nome":"Losartana"}]}'));
  vi.stubGlobal("fetch", buscar);
  vi.stubEnv("CLERK_SECRET_KEY", "teste");
  vi.stubEnv("IA_GATEWAY", "ligado");
  vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "conta");
  vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
  vi.stubEnv("GEMINI_API_KEY", "chave");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("/api/conceitos", () => {
  it("sem token: 401", async () => {
    usuario.id = null;
    expect((await chamar(pedido)).codigo).toBe(401);
    expect(buscar).not.toHaveBeenCalled();
  });

  it("gateway desligado: nenhuma chamada externa", async () => {
    vi.stubEnv("IA_GATEWAY", "desligado");
    expect((await chamar({ tarefa: "estado" })).corpo).toEqual({ ativo: false, provedores: [] });
    expect((await chamar(pedido)).codigo).toBe(503);
    expect(buscar).not.toHaveBeenCalled();
    expect(cota.reservar).not.toHaveBeenCalled();
  });

  it("sem aceite do provedor: nada é enviado", async () => {
    const r = await chamar({ ...pedido, aceitos: [] });
    expect(r.codigo).toBe(403);
    expect(buscar).not.toHaveBeenCalled();
  });

  it("sem cota: nada é enviado", async () => {
    cota.reservar.mockResolvedValue(false);
    expect((await chamar(pedido)).corpo).toEqual({ erro: "limite-diario" });
    expect(buscar).not.toHaveBeenCalled();
  });

  it("devolve os conceitos validados", async () => {
    const r = await chamar(pedido);
    expect(r.codigo).toBe(200);
    expect(r.corpo.resultado).toEqual([{ nome: "Losartana", sinonimos: [], amplos: [] }]);
    expect(String(buscar.mock.calls[0]![0])).toContain("api.cloudflare.com");
  });

  it("saída inválida: erro, sem usar Gemini", async () => {
    buscar.mockResolvedValue(respostaDaIa("desculpe, não sei"));
    const r = await chamar(pedido);
    expect(r.codigo).toBe(502);
    expect(buscar).toHaveBeenCalledTimes(1);
  });
});

describe("validação", () => {
  it("Gemini nunca é rota para anotações", () => {
    const rotas = rotasDeNotas({ GEMINI_API_KEY: "x", CLOUDFLARE_ACCOUNT_ID: "a", CLOUDFLARE_API_TOKEN: "b" });
    expect(rotas.map((r) => r.provedor)).toEqual(["cloudflare"]);
  });

  it("limita o tamanho e a quantidade de candidatas", () => {
    expect(montarPedido({ tarefa: "conceitos", nota: { texto: "a".repeat(1501) } })).toBeNull();
    const candidatas = Array.from({ length: 9 }, (_, i) => ({ n: i + 1, texto: "x" }));
    expect(montarPedido({ tarefa: "relacoes", nota: { texto: "x" }, candidatas })).toBeNull();
  });

  it("recusa número não enviado e tipo desconhecido", () => {
    const uma = (n: number, tipo: string) => JSON.stringify({ relacoes: [{ n, tipo, confianca: 0.9 }] });
    expect(lerRelacoes(uma(1, "causa_de"), 2)).toHaveLength(1);
    expect(lerRelacoes(uma(3, "causa_de"), 2)).toBeNull();
    expect(lerRelacoes(uma(1, "apague_tudo"), 2)).toBeNull();
  });

  it("recusa mais de 5 conceitos", () => {
    const seis = { conceitos: Array.from({ length: 6 }, (_, i) => ({ nome: `c${i}` })) };
    expect(lerConceitos(JSON.stringify(seis))).toBeNull();
  });
});

describe("complementos", () => {
  const ficha = "Losartana bloqueia o receptor AT1";
  const um = (item: string) => JSON.stringify({ itens: [item] });
  const corpo = { tarefa: "complementos", nota: { texto: ficha }, relacionadas: [], aceitos: ["cloudflare"] };

  it("aceita pergunta e lacuna", () => {
    expect(lerComplementos(um("Qual é o efeito de bloquear o AT1?"), ficha)).toHaveLength(1);
    expect(lerComplementos(um("Faltou registrar o mecanismo"), ficha)).toHaveLength(1);
  });

  it("recusa afirmação, número novo, lei e conduta", () => {
    for (const ruim of [
      "A losartana reduz a pressão",
      "Faltou registrar que a dose é alta",
      "A dose de 50 mg foi anotada?",
      "O que diz a lei sobre isso?",
      "O paciente deve suspender o uso?",
      "Isso baixa a pressão. Por quê?",
    ]) {
      expect(lerComplementos(um(ruim), ficha)).toBeNull();
    }
  });

  it("limita tamanho e quantidade", () => {
    expect(montarPedido({ ...corpo, nota: { texto: "a".repeat(601) } })).toBeNull();
    expect(montarPedido({ ...corpo, relacionadas: Array(6).fill("x") })).toBeNull();
    expect(lerComplementos(JSON.stringify({ itens: Array(4).fill("Por quê?") }), ficha)).toBeNull();
  });

  it("11º pedido do dia: nada é enviado e o limite geral é devolvido", async () => {
    cota.reservar.mockImplementation(async (id: string) => !id.startsWith("complementos:"));
    const r = await chamar(corpo);
    expect(r.corpo).toEqual({ erro: "limite-complementos" });
    expect(buscar).not.toHaveBeenCalled();
    expect(cota.concluir).toHaveBeenCalledWith("conectar:u1", 25, 0);
  });
});
