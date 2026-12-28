// api/_lib/ia/__tests__/ia.test.ts

import { describe, it, expect, beforeEach } from "vitest";
import { validarPoliticaGratuita } from "../politicaGratuita.js";
import { executarIa, resetarEstadoProvedoresParaTestes } from "../executar.js";

describe("Política Gratuita e Gateway de IA", () => {
  beforeEach(() => {
    resetarEstadoProvedoresParaTestes();
  });

  it("deve recusar modelo fora do catálogo", () => {
    const valido = validarPoliticaGratuita({
      provedor: "gemini",
      modelo: "modelo-pago-inexistente",
    });
    expect(valido).toBe(false);
  });

  it("deve recusar OpenRouter sem sufixo :free", () => {
    const valido = validarPoliticaGratuita({
      provedor: "openrouter",
      modelo: "@cf/google/gemma-4-26b-a4b-it",
      openrouterModelo: "anthropic/claude-3.5-sonnet",
    });
    expect(valido).toBe(false);
  });

  it("deve aceitar OpenRouter com sufixo :free em modelo válido (se testado)", () => {
    // Para teste conceitual se openrouter estivesse no catálogo, mas nosso catálogo atual é cloudflare e gemini
    const valido = validarPoliticaGratuita({
      provedor: "cloudflare",
      modelo: "@cf/google/gemma-4-26b-a4b-it",
      cloudflareTemAIgnitionOuGatewayCreditos: false,
    });
    expect(valido).toBe(true);
  });

  it("deve recusar Cloudflare se houver créditos de AI Gateway extras", () => {
    const valido = validarPoliticaGratuita({
      provedor: "cloudflare",
      modelo: "@cf/google/gemma-4-26b-a4b-it",
      cloudflareTemAIgnitionOuGatewayCreditos: true,
    });
    expect(valido).toBe(false);
  });

  it("deve recusar Gemini com grounding ativo", () => {
    const valido = validarPoliticaGratuita({
      provedor: "gemini",
      modelo: "gemini-3.1-flash-lite",
      geminiTemGroundingAtivo: true,
    });
    expect(valido).toBe(false);
  });

  it("deve retornar erro quando sem rotas elegíveis", async () => {
    const resultado = await executarIa("pontuar", "teste", "gemini", "modelo-invalido-inexistente");
    expect(resultado.sucesso).toBe(false);
    if (!resultado.sucesso) {
      expect(resultado.erro.codigo).toBe("modelo_indisponivel");
    }
  });
});
