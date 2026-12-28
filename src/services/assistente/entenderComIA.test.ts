import { describe, expect, it, vi } from 'vitest';
import { comandoDaResposta } from './entenderComIA';
import { executarIntencao } from './executarIntencao';

const fontes = (entender: any) => ({
  assuntos: async () => ({ disciplinas: [{ id: 'p', name: 'Português' }], topicos: [] }),
  resumo: async () => ({ revisoesAtrasadas: 0, revisoesHoje: 0, cota: 0, aulasHoje: 0, conteudosAtrasados: 0, tarefas: 0, proximas: [] }),
  entender,
});

describe('comandoDaResposta', () => {
  it.each([
    ['{"acao":"revisar"}', 'revisar'],
    ['```json\n{"acao":"atrasados","alvo":""}\n```', 'atrasados'],
    ['{"acao":"abrir_tela","alvo":"calendario"}', 'abrir calendario'],
    ['{"acao":"estudar","alvo":"Português"}', 'estudar portugues'],
  ])('%s', (texto, comando) => expect(comandoDaResposta(texto)).toBe(comando));

  it.each([
    '{"acao":"nenhuma"}',
    '{"acao":"apagar","alvo":"tudo"}',
    '{"acao":"anotar","alvo":"x"}',
    '{"acao":"abrir_tela","alvo":"geladeira"}',
    '{"acao":"constructor"}',
    '{"acao":"estudar"}',
    'não sei',
  ])('recusa %s', (texto) => expect(comandoDaResposta(texto)).toBeNull());
});

describe('assistente com IA', () => {
  it('não chama a IA quando o comando fixo já resolve', async () => {
    const entender = vi.fn();
    await executarIntencao('começar minhas revisões', 'u', fontes(entender));
    expect(entender).not.toHaveBeenCalled();
  });
  it('usa a ação escolhida pela IA', async () => {
    const r = await executarIntencao('bora pôr a revisão em dia', 'u', fontes(async () => ({ comando: 'revisar' })));
    expect(r.navegarPara).toBe('/revisar');
  });
  it('mostra o aviso quando a IA falha', async () => {
    const r = await executarIntencao('frase solta', 'u', fontes(async () => ({ aviso: 'sem cota' })));
    expect(r.texto).toBe('sem cota');
    expect(r.navegarPara).toBeUndefined();
  });
  it('sem resposta da IA continua "não entendi"', async () => {
    const r = await executarIntencao('frase solta', 'u', fontes(async () => null));
    expect(r.estado).toBe('nao-entendido');
  });
});
