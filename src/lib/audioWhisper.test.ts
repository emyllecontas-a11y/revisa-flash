import { describe, expect, it } from "vitest";
import { calcularRms, limparTextoWhisper, pareceSilencio, TAXA_WHISPER } from "./audioWhisper";

function onda(segundos: number, amplitude: number): Float32Array {
  const n = Math.floor(segundos * TAXA_WHISPER);
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = amplitude * Math.sin((2 * Math.PI * 440 * i) / TAXA_WHISPER);
  return a;
}

describe("calcularRms", () => {
  it("é 0 para vazio e para silêncio", () => {
    expect(calcularRms(new Float32Array(0))).toBe(0);
    expect(calcularRms(new Float32Array(100))).toBe(0);
  });

  it("calcula o RMS de uma senoide (amplitude / raiz de 2)", () => {
    expect(calcularRms(onda(1, 0.5))).toBeCloseTo(0.5 / Math.SQRT2, 2);
  });
});

describe("pareceSilencio", () => {
  it("áudio curto demais é descartado", () => {
    expect(pareceSilencio(onda(0.2, 0.5))).toBe(true);
  });

  it("áudio praticamente mudo é descartado", () => {
    expect(pareceSilencio(onda(2, 0.001))).toBe(true);
    expect(pareceSilencio(new Float32Array(TAXA_WHISPER * 2))).toBe(true);
  });

  it("fala normal passa", () => {
    expect(pareceSilencio(onda(2, 0.2))).toBe(false);
  });
});

describe("limparTextoWhisper", () => {
  it("tira espaços sobrando", () => {
    expect(limparTextoWhisper("  O que é   osteoblasto?  ")).toBe("O que é osteoblasto?");
  });

  it("mantém a pontuação e as maiúsculas que o modelo colocou", () => {
    expect(limparTextoWhisper(" Osteoblastos, células do osso, formam matriz.")).toBe(
      "Osteoblastos, células do osso, formam matriz.",
    );
  });

  it("descarta legenda inventada em silêncio", () => {
    expect(limparTextoWhisper("Legendas pela comunidade Amara.org")).toBe("");
    expect(limparTextoWhisper(" Legenda pela comunidade Amara.org.")).toBe("");
  });

  it("descarta etiqueta de som e despedida inventada", () => {
    expect(limparTextoWhisper("[Música]")).toBe("");
    expect(limparTextoWhisper("(aplausos)")).toBe("");
    expect(limparTextoWhisper("Obrigado por assistir!")).toBe("");
  });

  it("NÃO descarta frases legítimas que só contêm palavras parecidas", () => {
    expect(limparTextoWhisper("Obrigado por assistir à aula de histologia, vamos revisar.")).toBe(
      "Obrigado por assistir à aula de histologia, vamos revisar.",
    );
    expect(limparTextoWhisper("A música (som) afeta a cóclea.")).toBe(
      "A música (som) afeta a cóclea.",
    );
  });
});
