import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  VALIDADE_SESSAO_MS,
  gravarEstadoBanco,
  gravarFiltroBanco,
  gravarPosicaoPlayer,
  gravarSessaoBanco,
  lerEstadoBanco,
  lerFiltroBanco,
  lerPosicaoPlayer,
  lerSessaoBanco,
  limparPosicaoPlayer,
  limparSessaoBanco,
  type EstadoPlayerBanco,
  type SessaoBanco,
} from "./sessaoPersistida";

function memoria(limiteBytes = Infinity) {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => {
      if (v.length > limiteBytes) throw new Error("QuotaExceededError");
      m.set(k, v);
    },
    removeItem: (k: string) => void m.delete(k),
  };
}

const estado: EstadoPlayerBanco = {
  idx: 3,
  selecionada: "B",
  respostas: { q1: "A", q2: "C" },
  acertos: 1,
  erros: 1,
  erradas: [{ id: "q2", suaResposta: "C", respostaCorreta: "D" }],
  eliminadas: { 3: ["A"] },
  vistas: [0, 1, 2, 3],
  tempoQuestao: 42,
};

const sessao = (questoes: any[] | null): SessaoBanco => ({
  ids: ["q1", "q2", "q3"],
  questoes,
  resumoFiltro: "Direito Penal",
  filtro: { escolhas: { selecao: ["x"], bancas: [], anos: [] }, tipo: "", busca: "", ocultarFeitas: true },
  inicio: 0,
});

describe("sessaoPersistida", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", memoria());
  });

  it("guarda e devolve a sessão do banco com as MESMAS questões e a mesma ordem", () => {
    const qs = [{ id: "q1" }, { id: "q2" }, { id: "q3" }];
    gravarSessaoBanco("u1", sessao(qs));
    const lida = lerSessaoBanco("u1")!;
    expect(lida.ids).toEqual(["q1", "q2", "q3"]);
    expect(lida.questoes).toEqual(qs);
    expect(lerSessaoBanco("outra-pessoa")).toBeNull();
  });

  it("guarda e devolve o estado do player (posição, respostas, eliminadas)", () => {
    gravarEstadoBanco("u1", estado);
    expect(lerEstadoBanco("u1")).toEqual(estado);
  });

  it("uma sessão nova apaga o estado da anterior", () => {
    gravarEstadoBanco("u1", estado);
    gravarSessaoBanco("u1", sessao(null));
    expect(lerEstadoBanco("u1")).toBeNull();
  });

  it("se as questões não couberem no localStorage, guarda só os ids", () => {
    vi.stubGlobal("localStorage", memoria(500));
    const grandes = [{ id: "q1", enunciado: "x".repeat(2000) }];
    gravarSessaoBanco("u1", sessao(grandes));
    const lida = lerSessaoBanco("u1")!;
    expect(lida.ids).toEqual(["q1", "q2", "q3"]);
    expect(lida.questoes).toBeNull();
  });

  it("limparSessaoBanco remove sessão e estado", () => {
    gravarSessaoBanco("u1", sessao(null));
    gravarEstadoBanco("u1", estado);
    limparSessaoBanco("u1");
    expect(lerSessaoBanco("u1")).toBeNull();
    expect(lerEstadoBanco("u1")).toBeNull();
  });

  it("descarta sessão vencida", () => {
    const agora = Date.now();
    gravarFiltroBanco("u1", sessao(null).filtro);
    vi.spyOn(Date, "now").mockReturnValue(agora + VALIDADE_SESSAO_MS + 1000);
    expect(lerFiltroBanco("u1")).toBeNull();
    vi.restoreAllMocks();
  });

  it("não lança erro com localStorage quebrado ou JSON inválido", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => "{não é json",
      setItem: () => { throw new Error("bloqueado"); },
      removeItem: () => { throw new Error("bloqueado"); },
    });
    expect(lerSessaoBanco("u1")).toBeNull();
    expect(() => gravarEstadoBanco("u1", estado)).not.toThrow();
    expect(() => limparSessaoBanco("u1")).not.toThrow();
  });

  it("posição de lista/simulado é separada por pessoa e por id", () => {
    gravarPosicaoPlayer("lista", "u1", "L1", { idx: 7, selecionadas: { 8: "B" }, eliminadas: { 8: ["A"] } });
    gravarPosicaoPlayer("simulado", "u1", "L1", { idx: 2 });
    expect(lerPosicaoPlayer("lista", "u1", "L1")).toEqual({ idx: 7, selecionadas: { 8: "B" }, eliminadas: { 8: ["A"] } });
    expect(lerPosicaoPlayer("simulado", "u1", "L1")).toEqual({ idx: 2 });
    expect(lerPosicaoPlayer("lista", "u2", "L1")).toBeNull();
    limparPosicaoPlayer("lista", "u1", "L1");
    expect(lerPosicaoPlayer("lista", "u1", "L1")).toBeNull();
    expect(lerPosicaoPlayer("simulado", "u1", "L1")).toEqual({ idx: 2 });
  });
});
