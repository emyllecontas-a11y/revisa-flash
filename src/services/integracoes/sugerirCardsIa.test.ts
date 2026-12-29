import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cardParecido, semelhanca } from '@/lib/integracoes/semelhanca';
import { buscarSugestoes, descartarSugestao, limparMemoriaDeSugestoes } from './sugerirCardsIa';

const sugestao = { frente: 'O que a losartana bloqueia?', verso: 'O receptor AT1.' };
const base = {
  userId: 'u1',
  texto: 'Losartana bloqueia o receptor AT1',
  conceito: 'Losartana',
  frentes: [] as string[],
  aceitos: () => ['cloudflare'],
};
const resposta = () => vi.fn(async () => ({ tipo: 'ok' as const, dados: [sugestao] }));

beforeEach(() => limparMemoriaDeSugestoes());

describe('sugerir cards', () => {
  it('sem consentimento: nenhuma chamada', async () => {
    const pedir = resposta();
    const r = await buscarSugestoes({ ...base, aceitos: () => [] }, pedir);
    expect(r).toEqual({ tipo: 'erro', codigo: 'consentimento' });
    expect(pedir).not.toHaveBeenCalled();
  });

  it('desligou durante o pedido: não mostra', async () => {
    let lista = ['cloudflare'];
    const pedir = vi.fn(async () => {
      lista = [];
      return { tipo: 'ok' as const, dados: [sugestao] };
    });
    const r = await buscarSugestoes({ ...base, aceitos: () => lista }, pedir);
    expect(r).toEqual({ tipo: 'erro', codigo: 'consentimento' });
  });

  it('mesmo texto em menos de 10 minutos não envia de novo', async () => {
    const pedir = resposta();
    await buscarSugestoes(base, pedir, 1000);
    await buscarSugestoes(base, pedir, 2000);
    expect(pedir).toHaveBeenCalledTimes(1);
    await buscarSugestoes(base, pedir, 1000 + 11 * 60 * 1000);
    expect(pedir).toHaveBeenCalledTimes(2);
  });

  it('descartada não volta; outra conta não é afetada', async () => {
    const pedir = resposta();
    descartarSugestao('u1', base.texto, sugestao.frente, 1000);
    expect(await buscarSugestoes(base, pedir, 2000)).toEqual({ tipo: 'ok', itens: [] });
    expect(await buscarSugestoes({ ...base, userId: 'u2' }, pedir, 2000)).toEqual({ tipo: 'ok', itens: [sugestao] });
  });

  it('erro do servidor passa adiante', async () => {
    const pedir = vi.fn(async () => ({ tipo: 'erro' as const, codigo: 'limite_cards' as const }));
    expect(await buscarSugestoes(base, pedir)).toEqual({ tipo: 'erro', codigo: 'limite_cards' });
  });
});

describe('card parecido', () => {
  it('ignora acento, maiúscula e pontuação', () => {
    expect(semelhanca('O que é hipertensão?', 'o que e hipertensao')).toBe(1);
  });

  it('avisa quando é quase igual e não altera o card', () => {
    const card = Object.freeze({ front: 'O que a losartana bloqueia no corpo?' });
    expect(cardParecido('O que a losartana bloqueia no corpo humano?', [card])).toBe(card);
    expect(cardParecido('Qual o efeito adverso da furosemida?', [card])).toBeNull();
  });
});
