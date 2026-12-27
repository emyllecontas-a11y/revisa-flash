import { describe, expect, it } from 'vitest';
import { pistasDaAgenda, pistasDaSessao } from './pistas';

describe('pistas de contexto', () => {
  const sessao = { discipline: 'Português', topic: 'Verbos' };
  it('sessão parada não dá contexto', () => {
    expect(pistasDaSessao({ ...sessao, status: 'idle' }, { topicId: 'x' })).toBeNull();
  });
  it('sessão em andamento ou pausada usa a origem', () => {
    expect(pistasDaSessao({ ...sessao, status: 'running' }, { topicId: 'x' })?.topicoId).toBe('x');
    expect(pistasDaSessao({ ...sessao, status: 'paused' }, null)?.topicoNome).toBe('Verbos');
  });
  it('agenda só vale dentro do horário', () => {
    const eventos = [{ startTime: '09:00', endTime: '10:00', status: 'pending', discipline: 'SUS' }];
    expect(pistasDaAgenda(eventos, '09:30')?.disciplinaNome).toBe('SUS');
    expect(pistasDaAgenda(eventos, '10:00')).toBeNull();
  });
});
