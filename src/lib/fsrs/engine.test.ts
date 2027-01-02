import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { fsrs } from 'ts-fsrs';
import { answer, intervalFromStability, type Nota, type CartaoFsrs } from './engine';
import { normalizarSettings, paramsPadrao } from './params';
import { studyDay, studyDayDiff, dueAtStudyDay, isDue, lerData } from '@/lib/studyDay';

const tzAnterior = process.env.TZ;
beforeAll(() => { process.env.TZ = 'America/Fortaleza'; });
afterAll(() => { process.env.TZ = tzAnterior; });

const S = () => normalizarSettings();
const dia = (n: number) => new Date(2027, 0, 1 + n, 12);
const perto = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(0.001);

function responder(c: CartaoFsrs, nota: Nota, quando: Date, s = S()) {
  const r = answer(c, nota, quando, s);
  return { r, card: { ...c, ...r, scheduled_days: r.scheduledDays, lastReview: quando.toISOString() } };
}

describe('motor FSRS', () => {
  it('cartão novo', () => {
    const esperadoS = [0.212, 1.2931, 2.3065, 8.2956];
    const esperadoD = [6.4133, 5.1122, 2.1181, 1];
    ([1, 2, 3, 4] as Nota[]).forEach((n, i) => {
      const r = answer({ state: 0 }, n, dia(0), S());
      perto(r.stability, esperadoS[i]);
      perto(r.difficulty, esperadoD[i]);
      expect(r.retrievability).toBeNull();
    });
  });

  it('5 "Bom" no vencimento, com e sem teto', () => {
    const livre = { ...S(), maximum_interval: 36500 };
    const s180 = S();
    let a: CartaoFsrs = { state: 0 };
    let b: CartaoFsrs = { state: 0 };
    let da = 0;
    let db = 0;
    const est = [2.3065, 10.9643, 46.2802, 162.8622, 497.4472];
    const int = [2, 11, 46, 163, 497];
    for (let i = 0; i < 5; i++) {
      const x = responder(a, 3, dia(da), livre);
      perto(x.r.stability, est[i]);
      expect(x.r.scheduledDays).toBe(int[i]);
      a = x.card; da += x.r.scheduledDays;
      const y = responder(b, 3, dia(db), s180);
      expect(y.r.scheduledDays).toBeLessThanOrEqual(180);
      b = y.card; db += y.r.scheduledDays;
    }
  });

  it('S=10, D=5 em revisão', () => {
    const tabela: Record<number, number[]> = {
      10: [1.392, 23.2469, 32.0267, 51.2539],
      30: [1.6162, 36.1955, 53.5576, 91.5791],
      60: [1.804, 46.3374, 70.4214, 123.1632],
    };
    for (const [t, esperado] of Object.entries(tabela)) {
      const c = { state: 2, stability: 10, difficulty: 5, lastReview: dia(0).toISOString() };
      esperado.forEach((v, i) => perto(answer(c, (i + 1) as Nota, dia(Number(t)), S()).stability, v));
    }
  });

  it('roteiro de respostas', () => {
    const roteiro: [Nota, number][] = [[3, 0], [3, 1], [2, 2], [3, 5], [1, 1], [3, 0], [3, 2], [4, 4]];
    const est = [2.3065, 7.3153, 12.6148, 26.0861, 1.8789, 1.8939, 4.5231, 13.5175];
    let c: CartaoFsrs = { state: 0 };
    let d = 0;
    roteiro.forEach(([nota, passou], i) => {
      d += passou;
      const x = responder(c, nota, dia(d));
      perto(x.r.stability, est[i]);
      if (i === 4) expect([x.r.state, x.r.scheduledDays]).toEqual([3, 0]);
      c = x.card;
    });
  });

  it('intervalo pela estabilidade e limites das configurações', () => {
    perto(fsrs().calculate_interval_modifier(0.8), 3.31596);
    expect(intervalFromStability(1000, S())).toBe(180);
    expect(intervalFromStability(0.01, S())).toBe(1);
    expect(normalizarSettings({ retention: 2, reviews: 1, day_start: 9, fsrs_params: { w: [1] } }))
      .toMatchObject({ retention: 0.95, reviews: 50, day_start: 6, new: 100, fsrs_params: paramsPadrao() });
  });
});

describe('dia de estudo', () => {
  it('20h30 e 22h são o mesmo dia; antes das 4h é o dia anterior', () => {
    const a = new Date(2027, 0, 5, 20, 30);
    expect(studyDayDiff(a, new Date(2027, 0, 5, 22), 4)).toBe(0);
    const madrugada = new Date(2027, 0, 5, 3, 59);
    expect(studyDay(madrugada, 4)).toBe('2027-01-04');
    expect(studyDay(madrugada, 0)).toBe('2027-01-05');
    expect(studyDay(new Date(2027, 0, 5, 5, 59), 6)).toBe('2027-01-04');
  });

  it('data sem fuso é lida como UTC', () => {
    expect(lerData('2027-01-05T02:00:00').toISOString()).toBe('2027-01-05T02:00:00.000Z');
  });

  it('isDue', () => {
    const agora = new Date(2027, 0, 5, 12);
    expect(isDue({ state: 0 }, agora, 4)).toBe(true);
    expect(isDue({ state: 2, dueDate: dueAtStudyDay('2027-01-05', 0, 4) }, agora, 4)).toBe(true);
    expect(isDue({ state: 2, dueDate: dueAtStudyDay('2027-01-05', 1, 4) }, agora, 4)).toBe(false);
    expect(isDue({ state: 0, suspended: true }, agora, 4)).toBe(false);
  });

  it('virada do horário de verão', () => {
    process.env.TZ = 'America/New_York';
    const vence = new Date(dueAtStudyDay('2027-03-13', 1, 4));
    expect([vence.getDate(), vence.getHours()]).toEqual([14, 4]);
    expect(studyDayDiff(new Date(2027, 2, 13, 12), new Date(2027, 2, 15, 12), 4)).toBe(2);
    process.env.TZ = 'America/Fortaleza';
  });
});
