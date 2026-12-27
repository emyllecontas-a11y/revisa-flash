import { describe, it, expect } from 'vitest';
import { listarAtrasadas, marcarMovida } from './atividadeAtrasada';

const tarefa = { id: 't', name: 'Português - Teoria', color: '#000', activity_type: 'theory' };
const bloco = { id: 'b', task_id: 't', weekday: 3, start_time: '08:00', end_time: '09:00', effective_from: '2026-12-01' };
const base = { blocks: [bloco], extras: [], tasks: [tarefa], timelines: [], occurrences: [], pauses: [], lessons: [] };
const hoje = new Date(2026, 11, 27, 12); // domingo
const listar = (extra: object) => listarAtrasadas({ ...base, ...extra } as any, null, hoje);
const linha = (over: object) => ({
  source_type: 'block', source_id: 'b', occurrence_date: '2026-12-23', start_time: '08:00', end_time: '09:00', ...over,
});

describe('listarAtrasadas', () => {
  it('traz os dias planejados e não feitos', () => {
    expect(listar({}).map((e) => e.date)).toEqual(['2026-12-23', '2026-12-16', '2026-12-09', '2026-12-02']);
  });

  it('ignora feitas e excluídas', () => {
    const occurrences = [
      linha({ status: 'done' }),
      linha({ occurrence_date: '2026-12-16', status: 'pending', isDeleted: true }),
    ];
    expect(listar({ occurrences }).map((e) => e.date)).toEqual(['2026-12-09', '2026-12-02']);
  });

  it('lembra o dia original de uma atividade remarcada (inclusive domingo)', () => {
    const extras = [{ id: 'x', task_id: 't', weekdays: [6], week_starts: ['2026-12-21'], start_time: '08:00', end_time: '09:00' }];
    const occurrences = [linha({
      source_type: 'extra', source_id: 'x', occurrence_date: '2026-12-26', status: 'pending', theme: marcarMovida('2026-12-23'),
    })];
    expect(listar({ blocks: [], extras, occurrences })[0].originalDate).toBe('2026-12-23');
  });
});
