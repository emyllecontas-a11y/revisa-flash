import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { criarBlocoDeFala } from './blocoDeFala';

function montar() {
  const notas: string[] = [];
  const encerradas: string[] = [];
  const bloco = criarBlocoDeFala({
    criar: async (t) => String(notas.push(t) - 1),
    acrescentar: async (id, t) => {
      if (!notas[Number(id)]) return false;
      notas[Number(id)] += ` ${t}`;
      return true;
    },
    encerrar: (id) => encerradas.push(id),
  }, 6000);
  return { bloco, notas, encerradas };
}

describe('bloco de fala', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('junta trechos com pausas curtas e separa na pausa longa', async () => {
    const { bloco, notas, encerradas } = montar();
    await bloco.falar('a voz ativa');
    await vi.advanceTimersByTimeAsync(3000);
    await bloco.falar('tem sujeito agente');
    await vi.advanceTimersByTimeAsync(6000);
    await bloco.falar('outro assunto');
    expect(notas).toEqual(['a voz ativa tem sujeito agente', 'outro assunto']);
    expect(encerradas).toEqual(['0']);
  });

  it('não encerra enquanto ela ainda está falando', async () => {
    const { bloco, notas } = montar();
    await bloco.falar('começo');
    bloco.atividade('frase bem comprida ainda');
    await vi.advanceTimersByTimeAsync(20000);
    await bloco.falar('fim');
    expect(notas).toEqual(['começo fim']);
  });

  it('"errei" e microfone desligado começam anotação nova', async () => {
    const { bloco, notas } = montar();
    await bloco.falar('um');
    await bloco.falar('errei a crase');
    await bloco.fechar();
    await bloco.falar('dois');
    expect(notas).toEqual(['um', 'errei a crase', 'dois']);
  });
});
