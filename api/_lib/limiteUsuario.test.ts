// api/_lib/limiteUsuario.test.ts

import { describe, it, expect, beforeEach, vi } from "vitest";
import { excedeuLimite } from "./limiteUsuario.js";

describe("limiteUsuario", () => {
  beforeEach(() => {
    vi.useRealTimers();
  });

  it("permite requisições dentro do limite e bloqueia ao estourar", () => {
    const usuario = "user_test_1";
    const limite = 3;

    expect(excedeuLimite(usuario, limite)).toBe(false); // 1
    expect(excedeuLimite(usuario, limite)).toBe(false); // 2
    expect(excedeuLimite(usuario, limite)).toBe(false); // 3
    expect(excedeuLimite(usuario, limite)).toBe(true);  // 4 - estoura
  });

  it("libera após o minuto seguinte", () => {
    const usuario = "user_test_2";
    const limite = 2;
    const agoraFixo = 1000000;

    vi.useFakeTimers();
    vi.setSystemTime(agoraFixo);

    expect(excedeuLimite(usuario, limite)).toBe(false); // 1
    expect(excedeuLimite(usuario, limite)).toBe(false); // 2
    expect(excedeuLimite(usuario, limite)).toBe(true);  // 3 - estoura

    // Avança 61 segundos
    vi.setSystemTime(agoraFixo + 61_000);

    expect(excedeuLimite(usuario, limite)).toBe(false); // Deve liberar
  });
});
