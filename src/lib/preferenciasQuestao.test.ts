// Garante o armazenamento local: tamanho da letra, favoritas, separação por usuário,
// migração da versão antiga e que a sincronização não dispara novo envio.
import { describe, it, expect, beforeEach, vi } from 'vitest';

let mem: Record<string, string> = {};

async function carregarModulo() {
  vi.resetModules();
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (k: string) => (k in mem ? mem[k] : null),
      setItem: (k: string, v: string) => { mem[k] = String(v); },
      removeItem: (k: string) => { delete mem[k]; },
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  return await import('./preferenciasQuestao');
}

beforeEach(() => { mem = {}; });

describe('tamanho da letra', () => {
  it('padrão, aumentar, diminuir, limites e restaurar', async () => {
    const m = await carregarModulo();
    m.definirUsuarioQuestoes('u1');
    expect(m.lerEscalaFonte()).toBe(1);
    m.aumentarFonte(); m.aumentarFonte();
    expect(m.lerEscalaFonte()).toBe(1.2);
    m.diminuirFonte();
    expect(m.lerEscalaFonte()).toBe(1.1);
    for (let i = 0; i < 30; i++) m.aumentarFonte();
    expect(m.lerEscalaFonte()).toBe(1.8);
    for (let i = 0; i < 30; i++) m.diminuirFonte();
    expect(m.lerEscalaFonte()).toBe(0.8);
    m.restaurarFonte();
    expect(m.lerEscalaFonte()).toBe(1);
  });

  it('cada usuário tem a sua letra', async () => {
    const m = await carregarModulo();
    m.definirUsuarioQuestoes('u1'); m.aumentarFonte();
    m.definirUsuarioQuestoes('u2');
    expect(m.lerEscalaFonte()).toBe(1);
    m.definirUsuarioQuestoes('u1');
    expect(m.lerEscalaFonte()).toBe(1.1);
  });
});

describe('favoritas', () => {
  const dados = (id: string) => ({ id, resumo: 'r', area: 'Direito', instituicao: null, ano: 2024 });

  it('favoritar, desfavoritar e refavoritar', async () => {
    const m = await carregarModulo();
    m.definirUsuarioQuestoes('u1');
    expect(m.alternarFavorita(dados('banco:1'))).toBe(true);
    expect(m.ehFavorita('banco:1')).toBe(true);
    expect(m.alternarFavorita(dados('banco:1'))).toBe(false);
    expect(m.ehFavorita('banco:1')).toBe(false);
    // a removida continua guardada para sincronizar
    expect(m.lerTodasFavoritas()).toHaveLength(1);
    expect(m.lerTodasFavoritas()[0].removida).toBe(true);
    expect(m.alternarFavorita(dados('banco:1'))).toBe(true);
    expect(m.lerFavoritas()).toHaveLength(1);
  });

  it('mais recentes primeiro e a lista é estável entre leituras (evita loop do React)', async () => {
    const m = await carregarModulo();
    m.definirUsuarioQuestoes('u1');
    m.alternarFavorita(dados('a'));
    await new Promise((r) => setTimeout(r, 5));
    m.alternarFavorita(dados('b'));
    expect(m.lerFavoritas().map((f) => f.id)).toEqual(['b', 'a']);
    expect(m.lerFavoritas()).toBe(m.lerFavoritas());
    m.removerFavorita('b');
    expect(m.lerFavoritas().map((f) => f.id)).toEqual(['a']);
  });

  it('cada usuário tem as suas favoritas', async () => {
    const m = await carregarModulo();
    m.definirUsuarioQuestoes('u1'); m.alternarFavorita(dados('x'));
    m.definirUsuarioQuestoes('u2');
    expect(m.lerFavoritas()).toHaveLength(0);
    m.definirUsuarioQuestoes('u1');
    expect(m.lerFavoritas()).toHaveLength(1);
  });

  it('migra as favoritas e a letra da primeira versão para o primeiro usuário', async () => {
    mem['revisaflash_questoes_favoritas'] = JSON.stringify([
      { id: 'banco:7', resumo: 'antiga', em: '2026-12-01T10:00:00.000Z' },
    ]);
    mem['revisaflash_escala_fonte_questao'] = '1.3';
    const m = await carregarModulo();
    m.definirUsuarioQuestoes('u1');
    expect(m.lerFavoritas().map((f) => f.id)).toEqual(['banco:7']);
    expect(m.lerEscalaFonte()).toBe(1.3);
    expect(mem['revisaflash_questoes_favoritas']).toBeUndefined();
    expect(mem['revisaflash_escala_fonte_questao']).toBeUndefined();
    m.definirUsuarioQuestoes('u2');
    expect(m.lerFavoritas()).toHaveLength(0);
  });

  it('mudança da pessoa avisa a sincronização; mudança vinda da sincronização não avisa', async () => {
    const m = await carregarModulo();
    m.definirUsuarioQuestoes('u1');
    const aviso = vi.fn();
    m.aoMudarLocalQuestoes(aviso);
    m.alternarFavorita(dados('a'));
    m.aumentarFonte();
    expect(aviso).toHaveBeenCalledTimes(2);
    m.aplicarFavoritasSincronizadas([
      { id: 'z', resumo: 'vindo', em: '2026-12-01T00:00:00.000Z', atualizadoEm: '2026-12-01T00:00:00.000Z' },
    ]);
    m.aplicarEscalaSincronizada({ valor: 1.5, em: '2026-12-02T00:00:00.000Z' });
    expect(aviso).toHaveBeenCalledTimes(2);
    expect(m.ehFavorita('z')).toBe(true);
    expect(m.lerEscalaFonte()).toBe(1.5);
  });

  it('resumo limpa HTML/imagem e corta o texto longo', async () => {
    const m = await carregarModulo();
    expect(m.resumirEnunciado('<p>Olá&nbsp;<b>mundo</b></p> [IMAGEM: http://a/b.png] fim')).toBe('Olá mundo fim');
    expect(m.resumirEnunciado('a'.repeat(300))).toHaveLength(141);
  });
});
