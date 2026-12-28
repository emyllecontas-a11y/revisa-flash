// api/_lib/ia/__tests__/gatewayA3.test.ts

import { describe, it, expect, beforeEach } from "vitest";
import { criptografarChave, descriptografarChave } from "../cripto.js";

describe("Gateway IA - Fase A3 (Criptografia, Rotas e Cotas)", () => {
  const provedorTeste = "gemini";
  const chaveTeste = "AIzaSyTestKey123456789";

  beforeEach(() => {
    process.env.IA_CHAVE_MESTRA = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  });

  it("deve criptografar e descriptografar chave corretamente com AAD", () => {
    const criptografada = criptografarChave(chaveTeste, provedorTeste);
    expect(criptografada).toBeTypeOf("string");
    expect(criptografada.split(":")).toHaveLength(3);

    const descriptografada = descriptografarChave(criptografada, provedorTeste);
    expect(descriptografada).toBe(chaveTeste);
  });

  it("deve falhar ao descriptografar com cifra adulterada ou provedor incorreto", () => {
    const criptografada = criptografarChave(chaveTeste, provedorTeste);
    const partes = criptografada.split(":");
    // Adulterar tag ou texto
    partes[2] = "deadbeef" + partes[2].slice(8);
    const adulterada = partes.join(":");

    expect(() => descriptografarChave(adulterada, provedorTeste)).toThrow();
    expect(() => descriptografarChave(criptografada, "outro-provedor")).toThrow();
  });
});
