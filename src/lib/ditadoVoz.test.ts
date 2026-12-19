import { describe, expect, it } from "vitest";
import { formatarDitado, juntarDitado, juntarTranscricoes, mensagemErroDitado } from "./ditadoVoz";

describe("formatarDitado", () => {
  it("converte vírgula e ponto final falados", () => {
    expect(formatarDitado("olá vírgula tudo bem ponto final")).toBe("olá, tudo bem.");
  });

  it("converte interrogação e exclamação e capitaliza a frase seguinte", () => {
    expect(formatarDitado("o que é osteoblasto ponto de interrogação ele forma osso")).toBe(
      "o que é osteoblasto? Ele forma osso",
    );
    expect(formatarDitado("cuidado ponto de exclamação próxima frase")).toBe(
      "cuidado! Próxima frase",
    );
  });

  it("converte dois pontos e ponto e vírgula sem capitalizar", () => {
    expect(formatarDitado("itens dois pontos osso ponto e vírgula cartilagem")).toBe(
      "itens: osso; cartilagem",
    );
  });

  it("converte nova linha e capitaliza a linha seguinte", () => {
    expect(formatarDitado("primeira linha nova linha segunda linha")).toBe(
      "primeira linha\nSegunda linha",
    );
    expect(formatarDitado("a novo parágrafo b")).toBe("a\nB");
  });

  it("NÃO transforma a palavra 'ponto' sozinha em pontuação", () => {
    expect(formatarDitado("ponto de ossificação primário")).toBe("ponto de ossificação primário");
  });

  it("é insensível a maiúsculas nos comandos", () => {
    expect(formatarDitado("Olá Vírgula mundo")).toBe("Olá, mundo");
  });

  it("não mexe em abreviações e siglas que o reconhecedor já escreveu", () => {
    expect(formatarDitado("S.U.S. e p. ex. a lei")).toBe("S.U.S. e p. ex. a lei");
  });

  it("limpa espaços repetidos", () => {
    expect(formatarDitado("a   b    c")).toBe("a b c");
  });
});

describe("juntarDitado", () => {
  it("campo vazio: capitaliza o início e põe o cursor no fim do trecho", () => {
    expect(juntarDitado("", "olá vírgula mundo ponto final", "")).toEqual({
      texto: "Olá, mundo.",
      cursor: 11,
    });
  });

  it("acrescenta com espaço ao texto existente, sem capitalizar no meio da frase", () => {
    expect(juntarDitado("A mitocôndria", "produz energia", "")).toEqual({
      texto: "A mitocôndria produz energia",
      cursor: 28,
    });
  });

  it("capitaliza quando a frase anterior terminou", () => {
    expect(juntarDitado("Fim da frase.", "nova ideia", "").texto).toBe("Fim da frase. Nova ideia");
    expect(juntarDitado("linha um\n", "linha dois", "").texto).toBe("linha um\nLinha dois");
  });

  it("insere no meio do texto (cursor no meio) com espaços corretos", () => {
    const r = juntarDitado("A ", "b", "c");
    expect(r.texto).toBe("A b c");
    expect(r.cursor).toBe(3);
  });

  it("pontuação ditada gruda na palavra anterior", () => {
    expect(juntarDitado("Osteoblasto", "vírgula célula do osso", "").texto).toBe(
      "Osteoblasto, célula do osso",
    );
  });

  it("ditado vazio devolve o texto como estava", () => {
    expect(juntarDitado("abc", "   ", "def")).toEqual({ texto: "abcdef", cursor: 3 });
  });

  it("é idempotente quando recalculado a cada resultado parcial", () => {
    const antes = "Pergunta:";
    const a = juntarDitado(antes, "o que é", "").texto;
    const b = juntarDitado(antes, "o que é osteoblasto", "").texto;
    expect(a).toBe("Pergunta: o que é");
    expect(b).toBe("Pergunta: o que é osteoblasto");
  });
});

describe("juntarTranscricoes", () => {
  it("junta com um espaço e ignora vazios", () => {
    expect(juntarTranscricoes("a", "b")).toBe("a b");
    expect(juntarTranscricoes(" a ", " b ")).toBe("a b");
    expect(juntarTranscricoes("", "b")).toBe("b");
    expect(juntarTranscricoes("a", "")).toBe("a");
  });
});

describe("mensagemErroDitado", () => {
  it("traduz erros conhecidos e tem mensagem padrão", () => {
    expect(mensagemErroDitado("not-allowed")).toMatch(/Permissão do microfone/);
    expect(mensagemErroDitado("network")).toMatch(/internet/);
    expect(mensagemErroDitado("qualquer-coisa")).toMatch(/Não foi possível/);
  });
});
