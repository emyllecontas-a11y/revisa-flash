import { describe, it, expect } from 'vitest';
import { montarExportacao, paraJson, paraCsv } from './flashcardExport';

describe('flashcardExport', () => {
  const mockDb = {
    flashcards: {
      find: () => ({
        exec: async () => [
          {
            toJSON: () => ({
              id: 'card-1',
              user_id: 'user-1',
              deck_id: 'deck-1',
              topico: 'Anatomia',
              front: 'Oso temporal',
              back: 'Hueso del cráneo',
              front_image_url: 'http://img.com/1.png',
              back_image_url: null,
              createdAt: '2026-01-01T00:00:00.000Z',
              dueDate: '2026-01-05T00:00:00.000Z',
              reps: 2,
              lapses: 0,
              stability: 5.4,
              difficulty: 4.1,
              state: 1,
              lastReview: '2026-01-02T00:00:00.000Z',
              isDeleted: false
            })
          },
          {
            toJSON: () => ({
              id: 'card-2',
              user_id: 'user-2', // Outro usuário (deve ser excluído)
              deck_id: 'deck-1',
              topico: 'Anatomia',
              front: 'Card outro',
              back: 'Outro',
              isDeleted: false
            })
          },
          {
            toJSON: () => ({
              id: 'card-3',
              user_id: 'user-1',
              deck_id: 'deck-1',
              topico: 'Anatomia',
              front: 'Card deletado',
              back: 'Deletado',
              isDeleted: true // Excluído (deve ser excluído)
            })
          }
        ]
      })
    },
    decks: {
      find: () => ({
        exec: async () => [
          {
            toJSON: () => ({
              id: 'deck-1',
              user_id: 'user-1',
              name: 'Baralho Principal',
              isDeleted: false
            })
          }
        ]
      })
    }
  };

  it('montarExportacao filtra apenas cartões do próprio usuário e não excluídos, incluindo baralhos', async () => {
    const dados = await montarExportacao('user-1', mockDb as any);
    expect(dados.cartoes).toHaveLength(1);
    expect(dados.cartoes[0].id).toBe('card-1');
    expect(dados.cartoes[0].baralho).toBe('Baralho Principal');
    expect(dados.cartoes[0].front_image_url).toBe('http://img.com/1.png');
    expect(dados.baralhos).toHaveLength(1);
    expect(dados.baralhos[0].name).toBe('Baralho Principal');
  });

  it('paraJson gera estrutura correta', async () => {
    const dados = {
      exportadoEm: '2027-01-01',
      baralhos: [{ id: 'd1', name: 'B1' }],
      cartoes: [{ id: 'c1', baralho: 'B1', topico: 'T1', front: 'F1', back: 'B1', front_image_url: null, back_image_url: null, createdAt: '2026-01-01', dueDate: null, reps: 0, lapses: 0, stability: 0, difficulty: 0, state: 0, lastReview: null }]
    };
    const jsonStr = paraJson(dados);
    const parsed = JSON.parse(jsonStr);
    expect(parsed.versao).toBe(1);
    expect(parsed.exportadoEm).toBe('2027-01-01');
    expect(parsed.cartoes).toHaveLength(1);
  });

  it('paraCsv formata separador ponto e vírgula, aspas, quebra de linha, acentos e evita fórmulas com apóstrofo', () => {
    const dados = {
      exportadoEm: '2027-01-01',
      baralhos: [],
      cartoes: [
        {
          id: 'c1',
          baralho: 'Baralho "Especial"; Com quebra\nlinha',
          topico: 'Anatomia',
          front: '=SOMA(1;1)',
          back: 'Resposta com á é í ó ú',
          front_image_url: null,
          back_image_url: null,
          createdAt: '2026-01-01',
          dueDate: null,
          reps: 0,
          lapses: 0,
          stability: 0,
          difficulty: 0,
          state: 0,
          lastReview: null
        }
      ]
    };

    const csv = paraCsv(dados);
    // Verifica presença do BOM UTF-8 (\uFEFF)
    expect(csv.charCodeAt(0)).toBe(0xFEFF);
    // Verifica apóstrofo em célula que começa com =
    expect(csv).toContain('\'=SOMA(1;1)');
    // Verifica aspas duplas em campos com ; ou quebra de linha
    expect(csv).toContain('"Baralho ""Especial""; Com quebra\nlinha"');
    // Verifica acentos mantidos
    expect(csv).toContain('Resposta com á é í ó ú');
  });

  it('lida com lista vazia sem erros', async () => {
    const emptyDb = {
      flashcards: { find: () => ({ exec: async () => [] }) },
      decks: { find: () => ({ exec: async () => [] }) }
    };
    const dados = await montarExportacao('user-1', emptyDb as any);
    expect(dados.cartoes).toHaveLength(0);
    const json = paraJson(dados);
    expect(JSON.parse(json).cartoes).toHaveLength(0);
    const csv = paraCsv(dados);
    expect(csv).toBeTruthy();
  });

  it('inclui baralho compartilhado (dono outro) mantendo o nome, cartões só do usuário', async () => {
    const db = {
      flashcards: {
        find: () => ({
          exec: async () => [
            {
              toJSON: () => ({
                id: 'card-1',
                user_id: 'user-1',
                deck_id: 'deck-compartilhado',
                topico: 'Anatomia',
                front: 'Pergunta',
                back: 'Resposta',
                isDeleted: false
              })
            }
          ]
        })
      },
      decks: {
        find: () => ({
          exec: async () => [
            {
              toJSON: () => ({
                id: 'deck-compartilhado',
                user_id: 'outro-usuario',
                name: 'Baralho do Colega',
                isDeleted: false
              })
            }
          ]
        })
      }
    };

    const dados = await montarExportacao('user-1', db as any);
    expect(dados.cartoes).toHaveLength(1);
    expect(dados.cartoes[0].baralho).toBe('Baralho do Colega');
    expect(dados.baralhos).toHaveLength(1);
    expect(dados.baralhos[0].name).toBe('Baralho do Colega');
  });

  it('falha de leitura de cartões rejeita e não engole o erro', async () => {
    const db = {
      flashcards: {
        find: () => ({
          exec: async () => { throw new Error('falha ao ler cartões'); }
        })
      },
      decks: { find: () => ({ exec: async () => [] }) }
    };
    await expect(montarExportacao('user-1', db as any)).rejects.toThrow('falha ao ler cartões');
  });

  it('falha de leitura de baralhos rejeita e não engole o erro', async () => {
    const db = {
      flashcards: {
        find: () => ({
          exec: async () => [
            {
              toJSON: () => ({
                id: 'card-1',
                user_id: 'user-1',
                deck_id: 'deck-1',
                topico: 'T',
                front: 'F',
                back: 'B',
                isDeleted: false
              })
            }
          ]
        })
      },
      decks: {
        find: () => ({
          exec: async () => { throw new Error('falha ao ler baralhos'); }
        })
      }
    };
    await expect(montarExportacao('user-1', db as any)).rejects.toThrow('falha ao ler baralhos');
  });

  it('lança erro quando não há userId ou db', async () => {
    await expect(montarExportacao('', {} as any)).rejects.toThrow();
    await expect(montarExportacao('user-1', null as any)).rejects.toThrow();
  });
});
