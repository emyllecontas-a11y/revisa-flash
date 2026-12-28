import { beforeEach, describe, expect, it, vi } from 'vitest';
import { conteudoDaAnotacao, interpretarComando } from '@/lib/assistente/interpretarComando';
import { marcadorFalado } from '@/lib/notas/marcadores';

const banco = vi.hoisted(() => ({ texto: '', excluida: false }));
const pontuarTexto = vi.hoisted(() => vi.fn());

vi.mock('@/lib/pontuarTexto', () => ({ pontuarTexto }));
vi.mock('./dicionarioDeAssuntos', () => ({ observarDicionario: async () => { throw new Error('sem catálogo'); } }));
vi.mock('./notasRepositorio', () => ({
  proximaOrdem: async () => 1,
  criarNota: async (_u: string, _d: string, _o: number, _v: unknown[], inicial: { texto: string }) => {
    banco.texto = inicial.texto;
    return 'n1';
  },
  lerNota: async () => (banco.excluida ? null : { texto: banco.texto }),
  alterarNota: async (_u: string, _i: string, fn: (n: { texto: string }) => { texto?: string }) => {
    banco.texto = fn({ texto: banco.texto }).texto ?? banco.texto;
  },
  alterarVinculos: async () => {},
}));

const { pontuarAnotacao, prepararTexto, salvarAnotacao } = await import('./anotarPorVoz');

beforeEach(() => {
  banco.texto = 'Os verbos nao indicam acao';
  banco.excluida = false;
  pontuarTexto.mockReset();
});

describe('prefixos de anotação', () => {
  it.each(['anotar que x y', 'Anotar x y', 'anota que x y', 'anota x y', 'anote que x y', 'Anote, x y', 'por favor anote que x y'])(
    '%s',
    (frase) => {
      expect(interpretarComando(frase)).toBe('anotar');
      expect(conteudoDaAnotacao(frase)).toBe('x y');
    },
  );
  it('"abrir" e "revisar" depois do prefixo são conteúdo', () => {
    expect(interpretarComando('anotar que preciso abrir o calendário e revisar')).toBe('anotar');
  });
  it('só o prefixo pede o conteúdo', () => {
    expect(conteudoDaAnotacao('Anotar.')).toBe('');
    expect(conteudoDaAnotacao('anota que')).toBe('');
  });
  it('não confunde outras frases', () => {
    expect(conteudoDaAnotacao('anotarei depois')).toBeNull();
    expect(conteudoDaAnotacao('abrir o calendário')).toBeNull();
  });
});

describe('marcador falado', () => {
  it.each([
    ['dúvida quando usar o subjuntivo', 'duvida'],
    ['Duvida: o que é particípio', 'duvida'],
    ['Importante, decorar os irregulares', 'importante'],
    ['errei a conjugação de pôr', 'errei'],
    ['Tarefa: fazer exercícios', 'tarefa'],
  ])('%s', (frase, marcador) => {
    expect(marcadorFalado(frase)).toBe(marcador);
    expect(interpretarComando(frase)).toBe('anotar');
    expect(conteudoDaAnotacao(frase)).toBe(frase);
  });
  it('"anote dúvida ..." também marca', () => {
    expect(marcadorFalado(conteudoDaAnotacao('anote dúvida sobre verbos')!)).toBe('duvida');
  });
  it.each(['sem dúvida o verbo concorda', 'dúvidas sobre verbos', 'tenho uma dúvida', 'importantes são os verbos'])('não marca: %s', (frase) => {
    expect(marcadorFalado(frase)).toBeNull();
    expect(conteudoDaAnotacao(frase)).toBeNull();
  });
  it('não toma o lugar de outros pedidos', () => {
    expect(interpretarComando('tarefa de hoje')).not.toBe('anotar');
    expect(interpretarComando('tarefas de hoje')).toBe('tarefas_hoje');
    expect(conteudoDaAnotacao('dúvida')).toBeNull();
  });
});

describe('salvar e pontuar', () => {
  it('salva mesmo sem catálogo de assuntos', async () => {
    const r = await salvarAnotacao('u', 'os verbos vírgula', 'voz', async () => null);
    expect(r.texto).toBe('Os verbos,');
    expect(banco.texto).toBe('Os verbos,');
  });
  it('digitado fica como foi escrito', () => {
    expect(prepararTexto(' pH baixo ', 'digitado')).toBe('pH baixo');
  });
  it('aplica a pontuação', async () => {
    pontuarTexto.mockResolvedValue({ tipo: 'ok', texto: 'Os verbos nao indicam acao.' });
    expect(await pontuarAnotacao('u', 'n1', banco.texto)).toBe('pontuada');
    expect(banco.texto).toBe('Os verbos nao indicam acao.');
  });
  it('IA fora do ar: fica como foi falado', async () => {
    pontuarTexto.mockResolvedValue({ tipo: 'erro', codigo: 'indisponivel' });
    expect(await pontuarAnotacao('u', 'n1', banco.texto)).toBe('como-falada');
    expect(banco.texto).toBe('Os verbos nao indicam acao');
  });
  it('não sobrescreve edição feita durante a pontuação', async () => {
    const original = banco.texto;
    pontuarTexto.mockImplementation(async () => {
      banco.texto = 'Editado por mim';
      return { tipo: 'ok', texto: `${original}.` };
    });
    await pontuarAnotacao('u', 'n1', original);
    expect(banco.texto).toBe('Editado por mim');
  });
  it('não mexe se o usuário abriu a edição ou desfez', async () => {
    pontuarTexto.mockResolvedValue({ tipo: 'ok', texto: 'Os verbos nao indicam acao.' });
    await pontuarAnotacao('u', 'n1', banco.texto, () => false);
    banco.excluida = true;
    await pontuarAnotacao('u', 'n1', banco.texto);
    expect(banco.texto).toBe('Os verbos nao indicam acao');
  });
});
