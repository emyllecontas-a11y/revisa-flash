import { describe, it, expect } from "vitest";
import {
  segundaDaSemanaLocal,
  primeiroDiaDoMesLocal,
  inicioDoPeriodo,
  fimDoPeriodo,
  moverPeriodo,
  escolherTipoInicial,
} from "./periodoTemas";

// new Date(ano, mês-1, dia, hora, minuto) cria a data no relógio LOCAL do computador,
// que é o mesmo jeito que o app enxerga "agora".
const local = (a: number, m: number, d: number, h = 12, min = 0) => new Date(a, m - 1, d, h, min);

describe("segundaDaSemanaLocal", () => {
  it("qualquer dia da semana dá a mesma segunda-feira", () => {
    for (let dia = 7; dia <= 13; dia++) {
      expect(segundaDaSemanaLocal(local(2026, 12, dia))).toBe("2026-12-07");
    }
    expect(segundaDaSemanaLocal(local(2026, 12, 14))).toBe("2026-12-14");
  });

  it("à noite não pula de dia (o erro antigo do toISOString): segunda 22h continua segunda", () => {
    expect(segundaDaSemanaLocal(local(2026, 12, 7, 22, 0))).toBe("2026-12-07");
    expect(segundaDaSemanaLocal(local(2026, 12, 7, 23, 59))).toBe("2026-12-07");
  });

  it("domingo às 23h30 ainda é a semana que termina nele", () => {
    expect(segundaDaSemanaLocal(local(2026, 12, 13, 23, 30))).toBe("2026-12-07");
  });

  it("logo depois da meia-noite de segunda já é a semana nova", () => {
    expect(segundaDaSemanaLocal(local(2026, 12, 14, 0, 5))).toBe("2026-12-14");
  });

  it("atravessa virada de mês e de ano", () => {
    expect(segundaDaSemanaLocal(local(2027, 1, 1))).toBe("2026-12-28");
    expect(segundaDaSemanaLocal(local(2026, 3, 1))).toBe("2026-02-23");
  });
});

describe("primeiroDiaDoMesLocal / inicioDoPeriodo", () => {
  it("dia 1 do mês, também à noite no último dia do mês", () => {
    expect(primeiroDiaDoMesLocal(local(2026, 12, 25))).toBe("2026-12-01");
    expect(primeiroDiaDoMesLocal(local(2026, 12, 31, 23, 50))).toBe("2026-12-01");
    expect(primeiroDiaDoMesLocal(local(2027, 1, 1, 0, 10))).toBe("2027-01-01");
  });

  it("inicioDoPeriodo escolhe semana ou mês", () => {
    expect(inicioDoPeriodo(local(2026, 12, 10), "week")).toBe("2026-12-07");
    expect(inicioDoPeriodo(local(2026, 12, 10), "month")).toBe("2026-12-01");
  });
});

describe("fimDoPeriodo", () => {
  it("semana: início + 6 dias", () => {
    expect(fimDoPeriodo("2026-12-07", "week")).toBe("2026-12-13");
    expect(fimDoPeriodo("2026-12-28", "week")).toBe("2027-01-03");
  });

  it("mês: último dia, incluindo fevereiro de ano bissexto", () => {
    expect(fimDoPeriodo("2026-12-01", "month")).toBe("2026-12-31");
    expect(fimDoPeriodo("2026-02-01", "month")).toBe("2026-02-28");
    expect(fimDoPeriodo("2028-02-01", "month")).toBe("2028-02-29");
  });
});

describe("moverPeriodo", () => {
  it("semana anda de 7 em 7 dias e continua na segunda-feira", () => {
    expect(moverPeriodo("2026-12-07", "week", 1)).toBe("2026-12-14");
    expect(moverPeriodo("2026-12-07", "week", -1)).toBe("2026-11-30");
    expect(moverPeriodo("2026-12-28", "week", 1)).toBe("2027-01-04");
  });

  it("mês anda de mês em mês e continua no dia 1", () => {
    expect(moverPeriodo("2026-12-01", "month", 1)).toBe("2027-01-01");
    expect(moverPeriodo("2026-01-01", "month", -1)).toBe("2025-12-01");
    expect(moverPeriodo("2026-03-01", "month", -1)).toBe("2026-02-01");
  });

  it("cruzar a mudança de horário (outros fusos) não desloca o dia", () => {
    // Em fusos com horário de verão, 7 dias "em horas" nem sempre são 7 dias no calendário.
    expect(moverPeriodo("2026-03-02", "week", 1)).toBe("2026-03-09");
    expect(moverPeriodo("2026-10-26", "week", 1)).toBe("2026-11-02");
    expect(moverPeriodo("2026-03-23", "week", 1)).toBe("2026-03-30");
  });
});

describe("escolherTipoInicial", () => {
  const sem = { period_type: "week" as const, themes: ["Periodontia"] };
  const mes = { period_type: "month" as const, themes: ["Periodontia"] };

  it("só semanas → semana", () => {
    expect(escolherTipoInicial([sem, sem])).toBe("week");
  });

  it("só meses → mês", () => {
    expect(escolherTipoInicial([mes])).toBe("month");
  });

  it("os dois → semana", () => {
    expect(escolherTipoInicial([mes, sem])).toBe("week");
  });

  it("sem nada → semana", () => {
    expect(escolherTipoInicial([])).toBe("week");
  });

  it('período sem nenhum tema não conta como "ter dados"', () => {
    expect(escolherTipoInicial([{ period_type: "week", themes: [] }, mes])).toBe("month");
  });
});
