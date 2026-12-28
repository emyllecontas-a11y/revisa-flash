import { describe, expect, it } from 'vitest';
import { sugerirDatas } from './datasTranquilas';

// Segunda-feira, 28/12/2026
const hoje = new Date(2026, 11, 28, 10);
const tarefa = { id: 't', name: 'Estudo', color: '#000', activity_type: 'study' };
const bloco = (id: string, weekday: number, inicio: string, fim: string) => ({
  id, task_id: 't', weekday, start_time: inicio, end_time: fim,
  effective_from: '2026-01-01', effective_until: null, is_deleted: false,
});
const plano = (blocks: any[], pauses: any[] = []) =>
  ({ blocks, extras: [], timelines: [], tasks: [tarefa], occurrences: [], pauses, topics: new Map(), lessons: [] }) as any;
const atividade = { startTime: '19:00', endTime: '20:00' } as any;

describe('sugerirDatas', () => {
  it('dá 3 dias a partir de amanhã, com sábado e domingo', () => {
    const ocupados = [1, 2, 3, 4, 5].map((d) => bloco(`b${d}`, d, '08:00', '09:00'));
    const r = sugerirDatas(plano(ocupados), atividade, hoje);
    expect(r.map((d) => d.data)).toEqual(['2027-01-02', '2027-01-03', '2027-01-09']);
  });
  const todoDia = (inicio: string, fim: string) =>
    plano([0, 1, 2, 3, 4, 5, 6].map((d) => bloco(`b${d}`, d, inicio, fim)));

  it('mantém o mesmo horário quando está livre', () => {
    expect(sugerirDatas(plano([]), atividade, hoje)[0]).toMatchObject({ horario: '19:00', fim: '20:00' });
  });
  it('horário ocupado: sugere o livre mais próximo, com a mesma duração', () => {
    const r = sugerirDatas(todoDia('19:30', '21:00'), atividade, hoje);
    expect(r[0]).toMatchObject({ horario: '18:30', fim: '19:30' });
  });
  it('nunca sugere de madrugada', () => {
    const r = sugerirDatas(plano([]), { startTime: '02:00', endTime: '03:00' } as any, hoje);
    expect(r[0].horario).toBe('07:00');
  });
  it('dia cheio não é sugerido', () => {
    expect(sugerirDatas(todoDia('07:00', '23:00'), atividade, hoje)).toEqual([]);
  });
  it('pula os dias de pausa', () => {
    const pausa = { start_date: '2026-12-29', end_date: '2027-01-05' };
    expect(sugerirDatas(plano([], [pausa]), atividade, hoje)[0].data).toBe('2027-01-06');
  });
});
