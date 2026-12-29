import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { montarContextoDaTela } from './contextoDaTela';
import { gravarAceiteVoz } from './entenderComContexto';
import { criarEsperaDePausa, interpretarNaAula } from './modoAssistenteAula';

const contexto = montarContextoDaTela('/aulas/d1/a1', { disciplina: 'Cardiologia', aula: {} });

beforeEach(() => {
  const guardado = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => guardado.get(k) ?? null,
    setItem: (k: string, v: string) => void guardado.set(k, v),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('espera da pausa longa', () => {
  it('junta os trechos e envia uma vez só, depois da pausa', () => {
    vi.useFakeTimers();
    const enviado = vi.fn();
    const espera = criarEsperaDePausa(enviado, 1000);
    espera.ouvir('tenho uma dúvida', '');
    vi.advanceTimersByTime(900);
    espera.ouvir('', 'sobre');
    vi.advanceTimersByTime(5000);
    expect(enviado).not.toHaveBeenCalled();
    espera.ouvir('sobre isso', '');
    vi.advanceTimersByTime(1000);
    expect(enviado).toHaveBeenCalledTimes(1);
    expect(enviado).toHaveBeenCalledWith('tenho uma dúvida sobre isso');
  });

  it('retirar devolve o texto e não envia', () => {
    vi.useFakeTimers();
    const enviado = vi.fn();
    const espera = criarEsperaDePausa(enviado, 1000);
    espera.ouvir('meia frase', '');
    expect(espera.retirar()).toBe('meia frase');
    vi.advanceTimersByTime(2000);
    espera.enviar();
    expect(enviado).not.toHaveBeenCalled();
  });
});

describe('pedido dentro da aula', () => {
  it('desligado: não chama a IA', async () => {
    const entender = vi.fn();
    const r = await interpretarNaAula('u1', 'tenho uma dúvida', contexto, entender);
    expect('aviso' in r).toBe(true);
    expect(entender).not.toHaveBeenCalled();
  });

  it('ligado: devolve o pedido da IA com o contexto da aula', async () => {
    gravarAceiteVoz('u1', ['cloudflare']);
    const pedido = { intencao: 'duvida' as const, conceito: null, justificativa: null };
    const entender = vi.fn().mockResolvedValue(pedido);
    expect(await interpretarNaAula('u1', 'tenho uma dúvida', contexto, entender)).toEqual({ pedido });
    expect(entender).toHaveBeenCalledWith('u1', 'tenho uma dúvida', contexto);
    expect(contexto.tipo).toBe('aula');
  });

  it('motivo do erro não usa IA', async () => {
    gravarAceiteVoz('u1', ['cloudflare']);
    const entender = vi.fn();
    const r = await interpretarNaAula('u1', 'errei porque confundi os conceitos', contexto, entender);
    expect(r).toMatchObject({ pedido: { intencao: 'motivo_erro' } });
    expect(entender).not.toHaveBeenCalled();
  });

  it('não entendeu, sem cota ou falhou: avisa que vira anotação', async () => {
    gravarAceiteVoz('u1', ['cloudflare']);
    for (const entender of [
      vi.fn().mockResolvedValue(null),
      vi.fn().mockResolvedValue({ aviso: 'A cota acabou.' }),
      vi.fn().mockRejectedValue(new Error('rede')),
    ]) {
      const r = await interpretarNaAula('u1', 'qualquer coisa', contexto, entender);
      expect(r).toMatchObject({ aviso: expect.stringMatching(/anotação/i) });
    }
  });
});
