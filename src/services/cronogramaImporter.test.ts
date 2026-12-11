import { vi, describe, it, expect, beforeEach } from 'vitest';
import * as XLSX from 'xlsx';
import {
  parseCronogramaExcel, validateCronograma, buildImportPreview,
  normalizarAtividade, normalizarRegraTema, montarNomeTarefa, montarNomeTarefaLegado, montarNomeTarefaAnterior,
  tarefaDoBlocoRotina, montarEntradasConteudo,
  segundaDaSemana, primeiroDiaDoMes, somarDiasIso, formatarDataBR,
  resumirPeriodos, descreverContagem, topicoRepeteDisciplina,
} from './cronogramaImporter';
import { calcularConteudoNovo, normalizarNome } from './conteudoSugestaoService';

vi.mock('@/lib/db', () => ({
  getDb: vi.fn()
}));

import { getDb } from '@/lib/db';

function createMockExcelFile(rotinaExtra: any[][] = [], temasExtra: any[][] = [], tarefasExtra: any[][] = []): File {
  const wb = XLSX.utils.book_new();
  const rotinaData = [
    ['Instrução: Preencha sua rotina semanal'],
    ['Dia', 'Início', 'Fim', 'Disciplina', 'Tópico', 'Atividade', 'Cor'],
    ['Segunda', '07:15', '08:45', 'Português', 'Sílaba', 'theory', '#3B82F6'],
    ['Domingo', '19:30', '20:30', 'Revisão', 'Geral', 'review', '#F59E0B'],
    ...rotinaExtra
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rotinaData), 'Rotina');
  const temasData = [
    ['Instrução: Defina quais assuntos estudar'],
    ['Período início', 'Período fim', 'Tipo', 'Disciplina', 'Tópico'],
    ['2026-09-21', '2026-09-27', 'semana', 'Português', 'Sílaba'],
    ...temasExtra
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(temasData), 'Temas');
  const tarefasData = [
    ['Instrução: Opcional'],
    ['Nome', 'Tipo', 'Duração', 'Cor', 'Regra'],
    ['Teoria', 'theory', '90', '#3B82F6', 'period'],
    ...tarefasExtra
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(tarefasData), 'Tarefas');
  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  return new File([blob], 'test.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

describe('parseCronogramaExcel', () => {
  it('deve parsear Excel válido com 3 abas e dados corretos', async () => {
    const file = createMockExcelFile();
    const result = await parseCronogramaExcel(file);
    expect(result.blocks).toHaveLength(2);
    expect(result.blocks[0].weekday).toBe(1);
    expect(result.blocks[0].start_time).toBe('07:15:00');
    expect(result.blocks[1].weekday).toBe(0);
    expect(result.timelines).toHaveLength(1);
    expect(result.timelines[0].period_type).toBe('week');
    expect(result.timelines[0].period_start).toBe('2026-09-21');
    expect(result.tasks).toHaveLength(1);
    expect(result.tasks[0].name).toBe('Teoria');
    expect(result.errors).toHaveLength(0);
  });

  it('deve gerar erro para dia inválido', async () => {
    const file = createMockExcelFile([['Segundax', '07:15', '08:45', 'Português', '', 'theory', '']]);
    const result = await parseCronogramaExcel(file);
    expect(result.errors.some(e => e.includes('dia inválido'))).toBe(true);
  });

  it('deve gerar erro para horário inválido', async () => {
    const file = createMockExcelFile([['Segunda', '25:99', '08:45', 'Português', '', 'theory', '']]);
    const result = await parseCronogramaExcel(file);
    expect(result.errors.some(e => e.toLowerCase().includes('horário inválido'))).toBe(true);
  });

  it('Rotina sem Disciplina vira erro vermelho (não mais só aviso) e o bloco não entra', async () => {
    const file = createMockExcelFile([['Terça', '10:00', '11:00', '', '', 'theory', '']]);
    const result = await parseCronogramaExcel(file);
    expect(result.errors.some(e => e.includes('aba Rotina') && e.includes('Disciplina está vazia'))).toBe(true);
    expect(result.errors.some(e => e.includes('"Odontologia"'))).toBe(true);
    expect(result.blocks.some(b => b.start_time.startsWith('10:00'))).toBe(false);
  });

  it('Rotina com "Odontologia" na Disciplina é aceita, sem erro de grupo', async () => {
    const file = createMockExcelFile([['Segunda', '14:45', '15:30', 'Odontologia', 'Ordem por peso FGV', 'theory', '']]);
    const result = await parseCronogramaExcel(file);
    expect(result.errors).toEqual([]);
    expect(result.blocks.filter(b => b.discipline === 'Odontologia')).toHaveLength(1);
  });

  it('linha da Rotina com outros campos faltando continua só como aviso', async () => {
    const file = createMockExcelFile([['Segunda', '', '', 'Português', '', 'theory', '']]);
    const result = await parseCronogramaExcel(file);
    expect(result.errors).toEqual([]);
    expect(result.warnings.some(w => w.includes('obrigatório'))).toBe(true);
  });
});

describe('validateCronograma', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('deve fazer match de tópicos case-insensitive', async () => {
    const mockDb = {
      topics: {
        find: () => ({
          exec: async () => [
            { toJSON: () => ({ id: '1', name: 'Direitos Fundamentais', user_id: 'u1', isDeleted: false }) },
            { toJSON: () => ({ id: '2', name: 'Interpretação de Textos', user_id: 'u1', isDeleted: false }) }
          ]
        })
      }
    };
    (getDb as any).mockResolvedValue(mockDb);
    const data = {
      tasks: [],
      timelines: [
        { period_type: 'month' as const, period_start: '2026-11-01', discipline: 'Direito Constitucional', topic: 'direitos fundamentais' },
        { period_type: 'month' as const, period_start: '2026-11-01', discipline: 'Português', topic: 'INTERPRETAÇÃO DE TEXTOS' }
      ],
      blocks: [],
      warnings: [],
      errors: []
    };
    const result = await validateCronograma(data, 'u1');
    expect(result.topicMatches.size).toBe(2);
    expect(result.topicMisses).toHaveLength(0);
  });

  it('deve registrar tópicos não encontrados', async () => {
    const mockDb = {
      topics: {
        find: () => ({
          exec: async () => [
            { toJSON: () => ({ id: '1', name: 'Direitos Fundamentais', user_id: 'u1', isDeleted: false }) }
          ]
        })
      }
    };
    (getDb as any).mockResolvedValue(mockDb);
    const data = {
      tasks: [],
      timelines: [
        { period_type: 'month' as const, period_start: '2026-11-01', discipline: 'Direito Constitucional', topic: 'Direitos Fundamentais' },
        { period_type: 'month' as const, period_start: '2026-11-01', discipline: 'Português', topic: 'Gramática' }
      ],
      blocks: [],
      warnings: [],
      errors: []
    };
    const result = await validateCronograma(data, 'u1');
    expect(result.topicMatches.size).toBe(1);
    expect(result.topicMisses).toContain('Gramática');
    expect(result.warnings.some(w => w.includes('não encontrado'))).toBe(true);
  });
});

describe('buildImportPreview', () => {
  it('deve gerar preview com contagens corretas', () => {
    const validated = {
      tasks: [{ name: 'Teoria', activity_type: 'theory', duration_min: 90, color: '#3B82F6', theme_rule: 'period' }],
      timelines: [{ period_type: 'week' as const, period_start: '2026-09-21', discipline: 'Português', topic: 'Sílaba' }],
      blocks: [{ weekday: 1, start_time: '07:15:00', end_time: '08:45:00', discipline: 'Português', activity_type: 'theory' }],
      warnings: ['Aviso 1'],
      errors: [],
      topicMatches: new Map([['Sílaba', 'uuid-1']]),
      topicMisses: ['Gramática']
    };
    const preview = buildImportPreview(validated);
    expect(preview.taskCount).toBe(1);
    expect(preview.timelineCount).toBe(1);
    expect(preview.blockCount).toBe(1);
    expect(preview.topicMatchCount).toBe(1);
    expect(preview.topicMissCount).toBe(1);
    expect(preview.warnings).toHaveLength(1);
  });

  it('deve lidar com arrays vazios', () => {
    const validated = {
      tasks: [], timelines: [], blocks: [],
      warnings: [], errors: [],
      topicMatches: new Map(), topicMisses: []
    };
    const preview = buildImportPreview(validated);
    expect(preview.taskCount).toBe(0);
    expect(preview.timelineCount).toBe(0);
    expect(preview.blockCount).toBe(0);
  });
});

describe('idioma da importação: atividade e regra de tema em português', () => {
  it('aceita as palavras em português com maiúsculas, acentos e espaços extras (Rotina)', async () => {
    const file = createMockExcelFile([
      ['Terça', '09:00', '10:15', 'Direito', '', 'QUESTÕES', ''],
      ['Quarta', '09:00', '10:00', 'Direito', '', '  Revisão ', ''],
      ['Quinta', '09:00', '10:00', 'Direito', '', 'flashcards', ''],
      ['Sexta', '09:00', '10:00', 'Direito', '', 'Simulado', ''],
      ['Sábado', '09:00', '10:00', 'Direito', '', 'PAUSA', ''],
      ['Segunda', '11:00', '12:00', 'Direito', '', 'Outro', ''],
      ['Segunda', '13:00', '14:00', 'Direito', '', 'teoria', ''],
    ]);
    const result = await parseCronogramaExcel(file);
    expect(result.errors).toHaveLength(0);
    // os 2 primeiros blocos são os da planilha base; os novos vêm depois
    expect(result.blocks.slice(2).map(b => b.activity_type)).toEqual([
      'questions', 'review', 'cards', 'exam', 'break', 'other', 'theory',
    ]);
  });

  it('continua aceitando o inglês antigo', async () => {
    const file = createMockExcelFile([
      ['Segunda', '10:00', '11:00', 'Direito', '', 'questions', ''],
      ['Terça', '10:00', '11:00', 'Direito', '', 'Cards', ''],
      ['Quarta', '10:00', '11:00', 'Direito', '', 'EXAM', ''],
    ]);
    const result = await parseCronogramaExcel(file);
    expect(result.errors).toHaveLength(0);
    expect(result.blocks.slice(2).map(b => b.activity_type)).toEqual(['questions', 'cards', 'exam']);
  });

  it('atividade vazia na Rotina vira teoria', async () => {
    const file = createMockExcelFile([['Segunda', '10:00', '11:00', 'Direito', '', '', '']]);
    const result = await parseCronogramaExcel(file);
    expect(result.errors).toHaveLength(0);
    expect(result.blocks[2].activity_type).toBe('theory');
  });

  it('atividade desconhecida gera erro que lista as palavras em português', async () => {
    const file = createMockExcelFile([['Segunda', '10:00', '11:00', 'Direito', '', 'Estudar', '']]);
    const result = await parseCronogramaExcel(file);
    const erro = result.errors.find(e => e.includes('atividade inválida'));
    expect(erro).toBeDefined();
    expect(erro).toContain('Use: Teoria, Questões, Revisão, Flashcards, Simulado, Pausa ou Outro.');
    expect(result.blocks).toHaveLength(2);
  });

  it('não confunde nomes internos do JavaScript com atividade válida', async () => {
    const file = createMockExcelFile([['Segunda', '10:00', '11:00', 'Direito', '', 'constructor', '']]);
    const result = await parseCronogramaExcel(file);
    expect(result.errors.some(e => e.includes('atividade inválida'))).toBe(true);
  });

  it('aceita tipo e regra de tema em português na aba Tarefas', async () => {
    const file = createMockExcelFile([], [], [
      ['Estudo A', 'Questões', '60', '#10B981', 'Todos'],
      ['Estudo B', 'revisão', '30', '', 'nenhuma'],
      ['Estudo C', 'Teoria', '45', '', 'Do Período'],
      ['Estudo D', 'Flashcards', '20', '', ''],
      ['Estudo E', 'questions', '30', '', 'all'],
      ['Estudo F', 'Simulado', '120', '', 'sem tema'],
    ]);
    const result = await parseCronogramaExcel(file);
    expect(result.errors).toHaveLength(0);
    const porNome = (n: string) => result.tasks.find(t => t.name === n)!;
    expect(porNome('Estudo A')).toMatchObject({ activity_type: 'questions', theme_rule: 'all' });
    expect(porNome('Estudo B')).toMatchObject({ activity_type: 'review', theme_rule: 'none', color: '#3B82F6' });
    expect(porNome('Estudo C')).toMatchObject({ activity_type: 'theory', theme_rule: 'period' });
    expect(porNome('Estudo D')).toMatchObject({ activity_type: 'cards', theme_rule: 'period' });
    expect(porNome('Estudo E')).toMatchObject({ activity_type: 'questions', theme_rule: 'all' });
    expect(porNome('Estudo F')).toMatchObject({ activity_type: 'exam', theme_rule: 'none' });
  });

  it('regra de tema inválida gera erro que lista as palavras em português', async () => {
    const file = createMockExcelFile([], [], [['Estudo X', 'Teoria', '60', '', 'sempre']]);
    const result = await parseCronogramaExcel(file);
    const erro = result.errors.find(e => e.includes('regra de tema inválida'));
    expect(erro).toBeDefined();
    expect(erro).toContain('Use: do período, todos ou nenhum.');
    expect(result.tasks.some(t => t.name === 'Estudo X')).toBe(false);
  });

  it('tipo inválido na aba Tarefas gera erro que lista as palavras em português', async () => {
    const file = createMockExcelFile([], [], [['Estudo Y', 'Estudar', '60', '', '']]);
    const result = await parseCronogramaExcel(file);
    const erro = result.errors.find(e => e.includes('tipo inválido'));
    expect(erro).toBeDefined();
    expect(erro).toContain('Use: Teoria, Questões, Revisão, Flashcards, Simulado, Pausa ou Outro.');
  });
});

describe('normalizarAtividade / normalizarRegraTema', () => {
  it('traduz palavras em português e inglês antigo para o valor interno', () => {
    expect(normalizarAtividade('Questões')).toBe('questions');
    expect(normalizarAtividade('  QUESTOES  ')).toBe('questions');
    expect(normalizarAtividade('Revisão')).toBe('review');
    expect(normalizarAtividade('Flashcards')).toBe('cards');
    expect(normalizarAtividade('Outra')).toBe('other');
    expect(normalizarAtividade('theory')).toBe('theory');
  });

  it('vazio usa o padrão quando há; palavra desconhecida devolve null', () => {
    expect(normalizarAtividade('', 'theory')).toBe('theory');
    expect(normalizarAtividade(undefined, 'theory')).toBe('theory');
    expect(normalizarAtividade('')).toBeNull();
    expect(normalizarAtividade('Estudar')).toBeNull();
    expect(normalizarAtividade('constructor')).toBeNull();
  });

  it('regra de tema: português, inglês antigo, padrão e inválida', () => {
    expect(normalizarRegraTema('do período')).toBe('period');
    expect(normalizarRegraTema('Período')).toBe('period');
    expect(normalizarRegraTema('Tema do período')).toBe('period');
    expect(normalizarRegraTema('TODOS')).toBe('all');
    expect(normalizarRegraTema('todas')).toBe('all');
    expect(normalizarRegraTema('Todos os temas')).toBe('all');
    expect(normalizarRegraTema('Nenhum')).toBe('none');
    expect(normalizarRegraTema('sem tema')).toBe('none');
    expect(normalizarRegraTema('period')).toBe('period');
    expect(normalizarRegraTema('none')).toBe('none');
    expect(normalizarRegraTema('', 'period')).toBe('period');
    expect(normalizarRegraTema('sempre')).toBeNull();
  });
});

describe('montarNomeTarefa', () => {
  it('monta o nome em português com a disciplina antes: "Anatomia - Teoria"', () => {
    expect(montarNomeTarefa('theory', 'Anatomia')).toBe('Anatomia - Teoria');
    expect(montarNomeTarefa('questions', 'Anatomia')).toBe('Anatomia - Questões');
    expect(montarNomeTarefa('review', 'Anatomia')).toBe('Anatomia - Revisão');
    expect(montarNomeTarefa('cards', 'Anatomia')).toBe('Anatomia - Flashcards');
    expect(montarNomeTarefa('exam', 'Anatomia')).toBe('Anatomia - Simulado');
    expect(montarNomeTarefa('break', 'Anatomia')).toBe('Anatomia - Pausa');
    expect(montarNomeTarefa('other', 'Anatomia')).toBe('Anatomia - Outro');
  });

  it('se a disciplina é a própria atividade, usa só o rótulo (sem "Revisão - Revisão")', () => {
    expect(montarNomeTarefa('review', 'Revisão')).toBe('Revisão');
    expect(montarNomeTarefa('review', '  revisao ')).toBe('Revisão');
    expect(montarNomeTarefa('exam', 'Simulado')).toBe('Simulado');
    expect(montarNomeTarefa('cards', 'Revisão')).toBe('Revisão - Flashcards');
  });

  it('o formato anterior ("Teoria - Anatomia") continua disponível só para achar tarefas já criadas', () => {
    expect(montarNomeTarefaAnterior('theory', 'Anatomia')).toBe('Teoria - Anatomia');
    expect(montarNomeTarefaAnterior('review', 'Revisão')).toBe('Revisão - Revisão');
    expect(montarNomeTarefaAnterior('exam', 'Simulado')).toBe('Simulado - Simulado');
  });

  it('o nome antigo (inglês) continua disponível só para achar tarefas já criadas', () => {
    expect(montarNomeTarefaLegado('theory', 'Anatomia')).toBe('Theory - Anatomia');
    expect(montarNomeTarefaLegado('cards', 'Anatomia')).toBe('Cards - Anatomia');
    expect(montarNomeTarefaLegado('theory', 'Anatomia')).not.toBe(montarNomeTarefa('theory', 'Anatomia'));
  });
});

// Os testes do prompt de importação ficam em cronogramaPrompt.test.ts.

describe('aba Rotina nunca cria disciplina nem tópico', () => {
  // Rotina parecida com a real: estudo misturado com pausas, almoço, fechamentos etc.
  const rotinaReal: string[][] = [
    ['Segunda', '10:00', '10:15', 'Pausa', '', 'Pausa', ''],
    ['Segunda', '12:00', '13:00', 'Almoço', '', 'Pausa', ''],
    ['Segunda', '11:30', '12:00', 'Fechamento da manhã', '', 'Revisão', ''],
    ['Segunda', '17:30', '18:00', 'Fechamento da tarde', '', 'Revisão', ''],
    ['Terça', '14:00', '15:00', 'Reforço', 'Anatomia dental', 'Questões', ''],
    ['Terça', '15:00', '15:30', 'Flashcards', '', 'Flashcards', ''],
    ['Quarta', '08:00', '10:00', 'Odontologia', 'Periodontia', 'Teoria', ''],
  ];

  it('com o arquivo inteiro: só a aba Temas aparece como conteúdo novo', async () => {
    const file = createMockExcelFile(rotinaReal, [
      ['2026-09-28', '2026-10-04', 'semana', 'Periodontia', 'Raspagem'],
    ]);
    const parsed = await parseCronogramaExcel(file);
    expect(parsed.errors).toHaveLength(0);

    const entradas = montarEntradasConteudo(parsed);
    const novo = calcularConteudoNovo(entradas, [], []);

    // Temas da planilha base (Português/Sílaba) + a linha extra (Periodontia/Raspagem)
    expect(novo.disciplinasNovas).toEqual(['Português', 'Periodontia']);
    expect(novo.topicosNovos.map(t => t.nome)).toEqual(['Sílaba', 'Raspagem']);
    for (const nomeDaRotina of ['Pausa', 'Almoço', 'Fechamento da manhã', 'Fechamento da tarde', 'Reforço', 'Flashcards', 'Revisão']) {
      expect(novo.disciplinasNovas.map(normalizarNome)).not.toContain(normalizarNome(nomeDaRotina));
    }
    // Tópicos escritos só na Rotina também não viram tópico novo
    expect(novo.topicosNovos.map(t => t.nome)).not.toContain('Periodontia');
    expect(novo.topicosNovos.map(t => t.nome)).not.toContain('Anatomia dental');
  });

  it('sem nada na aba Temas, não sugere conteúdo nenhum', () => {
    const entradas = montarEntradasConteudo({ timelines: [] });
    expect(entradas).toEqual([]);
    const novo = calcularConteudoNovo(entradas, [], []);
    expect(novo.disciplinasNovas).toEqual([]);
    expect(novo.topicosNovos).toEqual([]);
  });

  it('a validação não avisa "tópico não encontrado" para tópicos da Rotina', async () => {
    vi.mocked(getDb).mockResolvedValue({ topics: { find: () => ({ exec: async () => [] }) } } as never);
    const result = await validateCronograma({
      tasks: [],
      timelines: [{ period_type: 'week', period_start: '2026-09-21', discipline: 'Periodontia', topic: 'Endodontia' }],
      blocks: [{ weekday: 1, start_time: '08:00:00', end_time: '10:00:00', discipline: 'Odontologia', topic: 'Periodontia', activity_type: 'theory' }],
      warnings: [], errors: [],
    }, 'u1');
    expect(result.topicMisses).toEqual(['Endodontia']);
    expect(result.warnings.some(w => w.includes('Periodontia'))).toBe(false);
  });
});

describe('tarefaDoBlocoRotina', () => {
  it('Pausa vira tarefa com nome simples e regra de tema "nenhum"', () => {
    expect(tarefaDoBlocoRotina({ activity_type: 'break', discipline: 'Almoço' })).toEqual({
      nome: 'Almoço',
      nomesAntigos: ['Pausa - Almoço', 'Break - Almoço'],
      activity_type: 'break',
      theme_rule: 'none',
    });
    const pausa = tarefaDoBlocoRotina({ activity_type: 'break', discipline: '  Pausa ' });
    expect(pausa.nome).toBe('Pausa');
    expect(pausa.theme_rule).toBe('none');
    expect(pausa.nomesAntigos).toEqual(['Pausa - Pausa', 'Break - Pausa']);
  });

  it('Pausa sem texto na coluna Disciplina se chama "Pausa"', () => {
    expect(tarefaDoBlocoRotina({ activity_type: 'break', discipline: '' }).nome).toBe('Pausa');
  });

  it('os outros tipos viram "Anatomia - Teoria" com tema do período', () => {
    expect(tarefaDoBlocoRotina({ activity_type: 'theory', discipline: 'Anatomia' })).toEqual({
      nome: 'Anatomia - Teoria',
      nomesAntigos: ['Teoria - Anatomia', 'Theory - Anatomia'],
      activity_type: 'theory',
      theme_rule: 'period',
    });
    expect(tarefaDoBlocoRotina({ activity_type: 'review', discipline: 'Fechamento da manhã' }).nome)
      .toBe('Fechamento da manhã - Revisão');
  });

  it('"Revisão" + revisão vira "Revisão" e acha a antiga "Revisão - Revisão"', () => {
    expect(tarefaDoBlocoRotina({ activity_type: 'review', discipline: 'Revisão' })).toEqual({
      nome: 'Revisão',
      nomesAntigos: ['Revisão - Revisão', 'Review - Revisão'],
      activity_type: 'review',
      theme_rule: 'period',
    });
  });
});

describe('aba Temas: grupos não são disciplina', () => {
  const semBanco = () =>
    vi.mocked(getDb).mockResolvedValue({ topics: { find: () => ({ exec: async () => [] }) } } as never);
  const linha = (discipline: string, topic?: string) =>
    ({ period_type: 'week' as const, period_start: '2026-09-28', discipline, topic });
  const dados = (timelines: ReturnType<typeof linha>[]) =>
    ({ tasks: [], timelines, blocks: [], warnings: [], errors: [] });

  it.each(['Odontologia', 'SUS/EBSERH', 'SUS e EBSERH'])('"%s" na coluna Disciplina dá erro claro no preview', async (grupo) => {
    semBanco();
    const result = await validateCronograma(dados([linha(grupo, 'Periodontia')]), 'u1');
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain(`"${grupo}"`);
    expect(result.errors[0]).toContain('grupo');
    expect(result.errors[0]).toContain('disciplina específica');
    expect(buildImportPreview(result).errors).toHaveLength(1);
  });

  it.each(['Odontologia', 'SUS/EBSERH', 'SUS e EBSERH'])('"%s" nunca é proposto como disciplina nova nem como tópico', (grupo) => {
    const entradas = montarEntradasConteudo({ timelines: [linha(grupo, 'Periodontia')] });
    expect(entradas).toEqual([]);
    const novo = calcularConteudoNovo(entradas, [], []);
    expect(novo.disciplinasNovas).toEqual([]);
    expect(novo.topicosNovos).toEqual([]);
  });

  it('mesmo que a disciplina "Odontologia" já exista no app, continua sendo erro', async () => {
    semBanco();
    const result = await validateCronograma(dados([linha('odontologia', 'Cirurgia')]), 'u1');
    expect(result.errors.some(e => e.includes('grupo'))).toBe(true);
  });

  it('o mesmo grupo repetido no mesmo período gera um erro só', async () => {
    semBanco();
    const result = await validateCronograma(dados([linha('Odontologia', 'A'), linha('Odontologia', 'B')]), 'u1');
    expect(result.errors).toHaveLength(1);
  });

  it('com a disciplina específica não há erro', async () => {
    semBanco();
    const result = await validateCronograma(dados([linha('Periodontia'), linha('SUS')]), 'u1');
    expect(result.errors).toEqual([]);
  });
});

describe('aba Temas: apelidos', () => {
  it('o apelido vira o nome real da disciplina na validação', async () => {
    vi.mocked(getDb).mockResolvedValue({ topics: { find: () => ({ exec: async () => [] }) } } as never);
    const result = await validateCronograma({
      tasks: [], blocks: [], warnings: [], errors: [],
      timelines: [
        { period_type: 'week', period_start: '2026-09-28', discipline: 'Patologia' },
        { period_type: 'week', period_start: '2026-09-28', discipline: 'EBSERH' },
      ],
    }, 'u1');
    expect(result.timelines.map(t => t.discipline)).toEqual(['Patologia oral', 'Legislação da EBSERH']);
  });

  it('o conteúdo novo é calculado com o nome real, e acha a disciplina que já existe', () => {
    const entradas = montarEntradasConteudo({
      timelines: [{ period_type: 'week', period_start: '2026-09-28', discipline: 'Patologia' }],
    });
    expect(entradas).toEqual([{ disciplina: 'Patologia oral', topico: undefined }]);
    const novo = calcularConteudoNovo(
      entradas,
      [{ id: 'd1', name: 'Patologia oral', normName: normalizarNome('Patologia oral') }],
      [],
    );
    expect(novo.disciplinasNovas).toEqual([]);
    expect(novo.mapaExistentes.get('patologia oral')).toBe('d1');
  });
});

describe('aba Temas: Tópico é opcional', () => {
  it('a linha vale só com a disciplina (sem aviso de campo faltando)', async () => {
    const file = createMockExcelFile([], [['2026-09-28', '2026-10-04', 'semana', 'Periodontia', '']]);
    const parsed = await parseCronogramaExcel(file);
    expect(parsed.timelines).toHaveLength(2);
    expect(parsed.timelines[1].discipline).toBe('Periodontia');
    expect(parsed.timelines[1].topic).toBeUndefined();
    expect(parsed.warnings.some(w => w.includes('aba Temas'))).toBe(false);
    expect(parsed.errors).toHaveLength(0);
  });

  it('sem Tópico a linha não pede conferência de tópico nem aviso de "não encontrado"', async () => {
    vi.mocked(getDb).mockResolvedValue({ topics: { find: () => ({ exec: async () => [] }) } } as never);
    const result = await validateCronograma({
      tasks: [], blocks: [], warnings: [], errors: [],
      timelines: [{ period_type: 'week', period_start: '2026-09-28', discipline: 'Periodontia' }],
    }, 'u1');
    expect(result.topicMisses).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it('sem Tópico, só a disciplina é conferida (propõe nova só se não existir)', () => {
    const entradas = montarEntradasConteudo({
      timelines: [{ period_type: 'week', period_start: '2026-09-28', discipline: 'Periodontia' }],
    });
    expect(entradas).toEqual([{ disciplina: 'Periodontia', topico: undefined }]);
    const novo = calcularConteudoNovo(entradas, [{ id: 'd1', name: 'Periodontia', normName: 'periodontia' }], []);
    expect(novo.disciplinasNovas).toEqual([]);
    expect(novo.topicosNovos).toEqual([]);
  });
});

describe('aba Temas: Revisão, Simulado e Questões são só texto', () => {
  const periodo = '2026-09-28';
  const existentes = [
    { id: 'sus', name: 'SUS', normName: 'sus' },
    { id: 'mat', name: 'Matemática', normName: 'matematica' },
  ];

  it('"Revisão geral da semana" como disciplina não vira disciplina nem tópico', () => {
    const entradas = montarEntradasConteudo({
      timelines: [{ period_type: 'week', period_start: periodo, discipline: 'Revisão geral da semana' }],
    });
    expect(entradas).toEqual([]);
  });

  it('"Revisão geral..." como tópico não é proposto como tópico novo', () => {
    const entradas = montarEntradasConteudo({
      timelines: [{ period_type: 'week', period_start: periodo, discipline: 'SUS', topic: 'Revisão geral do SUS' }],
    });
    expect(entradas).toEqual([{ disciplina: 'SUS', topico: undefined }]);
    const novo = calcularConteudoNovo(entradas, existentes, []);
    expect(novo.topicosNovos).toEqual([]);
    expect(novo.disciplinasNovas).toEqual([]);
  });

  it('os casos reais (Simulado final, Questões e revisão, alternado) não geram nada novo', () => {
    const entradas = montarEntradasConteudo({
      timelines: [
        { period_type: 'week', period_start: periodo, discipline: 'SUS', topic: 'Simulado final SUS/EBSERH' },
        { period_type: 'week', period_start: periodo, discipline: 'Matemática', topic: 'Questões e revisão' },
        { period_type: 'week', period_start: periodo, discipline: 'SUS', topic: 'alternado' },
        { period_type: 'week', period_start: periodo, discipline: 'SUS', topic: 'Revisão SUS (1/2): leis, decretos, PNAB, RAS' },
      ],
    });
    const novo = calcularConteudoNovo(entradas, existentes, []);
    expect(novo.disciplinasNovas).toEqual([]);
    expect(novo.topicosNovos).toEqual([]);
  });

  it('a validação não avisa "tópico não encontrado" para esses textos', async () => {
    vi.mocked(getDb).mockResolvedValue({ topics: { find: () => ({ exec: async () => [] }) } } as never);
    const result = await validateCronograma({
      tasks: [], blocks: [], warnings: [], errors: [],
      timelines: [
        { period_type: 'week', period_start: periodo, discipline: 'Matemática', topic: 'Questões e revisão' },
        { period_type: 'week', period_start: periodo, discipline: 'Revisão geral da semana' },
      ],
    }, 'u1');
    expect(result.topicMisses).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.errors).toEqual([]);
  });

  it('um assunto de verdade ao lado continua sendo proposto normalmente', () => {
    const entradas = montarEntradasConteudo({
      timelines: [
        { period_type: 'week', period_start: periodo, discipline: 'SUS', topic: 'Questões e revisão' },
        { period_type: 'week', period_start: periodo, discipline: 'SUS', topic: 'Lei 8080' },
      ],
    });
    const novo = calcularConteudoNovo(entradas, existentes, []);
    expect(novo.topicosNovos).toEqual([{ disciplina: 'SUS', nome: 'Lei 8080' }]);
  });
});

describe('aba Temas: datas normalizadas (semana = segunda-feira, mês = dia 1)', () => {
  // Cada teste passa SÓ as linhas de Temas que importam; a linha padrão do arquivo de teste (2026-09-21) também vem junto.
  const temasDe = (parsed: Awaited<ReturnType<typeof parseCronogramaExcel>>) =>
    parsed.timelines.filter((t) => t.period_start !== '2026-09-21');

  it('semana que começa numa quarta vira a segunda-feira da mesma semana', async () => {
    const file = createMockExcelFile([], [['2026-12-09', '2026-12-15', 'semana', 'Periodontia', 'Cirurgia']]);
    const parsed = await parseCronogramaExcel(file);
    const [tl] = temasDe(parsed);
    expect(tl.period_type).toBe('week');
    expect(tl.period_start).toBe('2026-12-07');
    expect(parsed.errors).toHaveLength(0);
  });

  it('avisa que moveu a data para a segunda-feira, dizendo o dia original', async () => {
    const file = createMockExcelFile([], [['2026-12-09', '2026-12-15', 'semana', 'Periodontia', '']]);
    const parsed = await parseCronogramaExcel(file);
    const aviso = parsed.warnings.find((w) => w.includes('quarta-feira 09/12/2026'));
    expect(aviso).toBeDefined();
    expect(aviso).toContain('segunda-feira 07/12/2026');
  });

  it('semana que já começa na segunda não gera aviso de mudança', async () => {
    const file = createMockExcelFile([], [['2026-12-07', '2026-12-13', 'semana', 'Periodontia', '']]);
    const parsed = await parseCronogramaExcel(file);
    expect(temasDe(parsed)[0].period_start).toBe('2026-12-07');
    expect(parsed.warnings).toHaveLength(0);
  });

  it('domingo pertence à semana que termina nele (vai para a segunda anterior)', async () => {
    const file = createMockExcelFile([], [['2026-12-13', '', 'semana', 'Periodontia', '']]);
    const parsed = await parseCronogramaExcel(file);
    expect(temasDe(parsed)[0].period_start).toBe('2026-12-07');
  });

  it('funciona com data no formato DD/MM/AAAA', async () => {
    const file = createMockExcelFile([], [['09/12/2026', '', 'semana', 'Periodontia', '']]);
    const parsed = await parseCronogramaExcel(file);
    expect(temasDe(parsed)[0].period_start).toBe('2026-12-07');
  });

  it('funciona com data que vem do Excel como número de série', async () => {
    const serial = (Date.UTC(2026, 11, 9) - Date.UTC(1899, 11, 30)) / 86400000; // 09/12/2026
    const file = createMockExcelFile([], [[serial, '', 'semana', 'Periodontia', '']]);
    const parsed = await parseCronogramaExcel(file);
    expect(temasDe(parsed)[0].period_start).toBe('2026-12-07');
  });

  it('virada de ano: sexta 2027-01-01 vai para a segunda 2026-12-28', async () => {
    const file = createMockExcelFile([], [['2027-01-01', '', 'semana', 'Periodontia', '']]);
    const parsed = await parseCronogramaExcel(file);
    expect(temasDe(parsed)[0].period_start).toBe('2026-12-28');
  });

  it('linhas de dias diferentes da mesma semana ficam com o MESMO início (viram um período só na gravação)', async () => {
    const file = createMockExcelFile([], [
      ['2026-12-07', '2026-12-13', 'semana', 'Periodontia', 'Cirurgia'],
      ['2026-12-09', '2026-12-15', 'semana', 'Endodontia', 'Canal'],
      ['2026-12-11', '2026-12-17', 'semana', 'Dentística', 'Resina'],
    ]);
    const parsed = await parseCronogramaExcel(file);
    const inicios = new Set(temasDe(parsed).map((t) => `${t.period_type}::${t.period_start}`));
    expect(temasDe(parsed)).toHaveLength(3);
    expect([...inicios]).toEqual(['week::2026-12-07']);
  });

  it('linha "mês" vai para o dia 1 e não gera aviso de data fim', async () => {
    const file = createMockExcelFile([], [['2026-12-25', '2026-12-31', 'mês', 'Periodontia', '']]);
    const parsed = await parseCronogramaExcel(file);
    const [tl] = temasDe(parsed);
    expect(tl.period_type).toBe('month');
    expect(tl.period_start).toBe('2026-12-01');
    expect(parsed.warnings).toHaveLength(0);
  });

  it('data fim que não bate com início + 6 dias gera aviso com as datas em português', async () => {
    const file = createMockExcelFile([], [['2026-12-07', '2026-12-20', 'semana', 'Periodontia', '']]);
    const parsed = await parseCronogramaExcel(file);
    const aviso = parsed.warnings.find((w) => w.includes('data fim'));
    expect(aviso).toBeDefined();
    expect(aviso).toContain('20/12/2026');
    expect(aviso).toContain('13/12/2026');
    expect(aviso).toContain('07/12/2026 a 13/12/2026');
    expect(parsed.errors).toHaveLength(0);
  });

  it('data fim certa (início + 6) ou em branco não gera aviso', async () => {
    const file = createMockExcelFile([], [
      ['2026-12-07', '2026-12-13', 'semana', 'Periodontia', ''],
      ['2026-12-14', '', 'semana', 'Endodontia', ''],
    ]);
    const parsed = await parseCronogramaExcel(file);
    expect(parsed.warnings.filter((w) => w.includes('data fim'))).toHaveLength(0);
  });

  it('data fim inválida vira aviso (não erro) e a linha continua valendo', async () => {
    const file = createMockExcelFile([], [['2026-12-07', 'amanhã', 'semana', 'Periodontia', '']]);
    const parsed = await parseCronogramaExcel(file);
    expect(parsed.errors).toHaveLength(0);
    expect(parsed.warnings.some((w) => w.includes('data fim') && w.includes('amanhã'))).toBe(true);
    expect(temasDe(parsed)).toHaveLength(1);
  });

  it('dia que não existe no calendário (30/02) vira erro daquela linha', async () => {
    const file = createMockExcelFile([], [['2026-02-30', '', 'semana', 'Periodontia', '']]);
    const parsed = await parseCronogramaExcel(file);
    expect(parsed.errors.some((e) => e.includes('aba Temas') && e.includes('não existe'))).toBe(true);
    expect(temasDe(parsed)).toHaveLength(0);
  });
});

describe('funções de data do importador (sem fuso horário)', () => {
  it('segundaDaSemana: todos os dias de uma semana dão a mesma segunda', () => {
    const dias = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'];
    for (const d of dias) expect(segundaDaSemana(d)).toBe('2026-12-07');
    expect(segundaDaSemana('2026-12-14')).toBe('2026-12-14');
  });

  it('primeiroDiaDoMes', () => {
    expect(primeiroDiaDoMes('2026-12-25')).toBe('2026-12-01');
    expect(primeiroDiaDoMes('2027-01-01')).toBe('2027-01-01');
  });

  it('somarDiasIso atravessa mês e ano e o horário de verão', () => {
    expect(somarDiasIso('2026-12-28', 6)).toBe('2027-01-03');
    expect(somarDiasIso('2028-02-28', 2)).toBe('2028-03-01'); // 2028 é bissexto
    expect(somarDiasIso('2026-10-31', 7)).toBe('2026-11-07');
  });

  it('formatarDataBR', () => {
    expect(formatarDataBR('2026-12-07')).toBe('07/12/2026');
  });

  it('data que não existe lança erro', () => {
    expect(() => segundaDaSemana('2026-02-30')).toThrow();
    expect(() => primeiroDiaDoMes('2026-13-01')).toThrow();
  });
});

describe('resumirPeriodos: resumo dos períodos da aba Temas', () => {
  const semana = (inicio: string) => ({ period_type: 'week' as const, period_start: inicio });
  const mes = (inicio: string) => ({ period_type: 'month' as const, period_start: inicio });
  const semanasSeguidas = (inicio: string, quantas: number) =>
    Array.from({ length: quantas }, (_, i) => semana(somarDiasIso(inicio, i * 7)));

  it('15 semanas seguidas: "15 semanas, de 07/12/2026 a 21/03/2027" (fim = domingo da última semana)', () => {
    const r = resumirPeriodos(semanasSeguidas('2026-12-07', 15));
    expect(r.texto).toBe('15 semanas, de 07/12/2026 a 21/03/2027');
    expect(r.semanas).toBe(15);
    expect(r.meses).toBe(0);
    expect(r.total).toBe(15);
  });

  it('conta períodos DISTINTOS, não linhas (vários tópicos na mesma semana)', () => {
    const linhas = [semana('2026-12-07'), semana('2026-12-07'), semana('2026-12-07'), semana('2026-12-14')];
    const r = resumirPeriodos(linhas);
    expect(r.total).toBe(2);
    expect(r.texto).toBe('2 semanas, de 07/12/2026 a 20/12/2026');
  });

  it('uma só semana fica no singular', () => {
    expect(resumirPeriodos([semana('2026-12-07')]).texto).toBe('1 semana, de 07/12/2026 a 13/12/2026');
  });

  it('não depende da ordem das linhas', () => {
    const r = resumirPeriodos([semana('2026-12-21'), semana('2026-12-07'), semana('2026-12-14')]);
    expect(r.texto).toBe('3 semanas, de 07/12/2026 a 27/12/2026');
  });

  it('avisa quando há semanas sem tema no meio', () => {
    const r = resumirPeriodos([semana('2026-12-07'), semana('2026-12-21')]);
    expect(r.total).toBe(2);
    expect(r.texto).toBe('2 semanas, de 07/12/2026 a 27/12/2026 (há semanas sem tema no meio)');
  });

  it('atravessa a virada de ano', () => {
    const r = resumirPeriodos(semanasSeguidas('2026-12-28', 2));
    expect(r.texto).toBe('2 semanas, de 28/12/2026 a 10/01/2027');
  });

  it('meses: fim é o último dia do mês (inclui fevereiro de ano bissexto)', () => {
    expect(resumirPeriodos([mes('2026-12-01'), mes('2027-01-01'), mes('2027-02-01')]).texto)
      .toBe('3 meses, de 01/12/2026 a 28/02/2027');
    expect(resumirPeriodos([mes('2028-02-01')]).texto).toBe('1 mês, de 01/02/2028 a 29/02/2028');
  });

  it('avisa quando há meses sem tema no meio', () => {
    expect(resumirPeriodos([mes('2026-12-01'), mes('2027-02-01')]).texto)
      .toBe('2 meses, de 01/12/2026 a 28/02/2027 (há meses sem tema no meio)');
  });

  it('semanas e meses juntos aparecem separados por ponto e vírgula', () => {
    const r = resumirPeriodos([...semanasSeguidas('2026-12-07', 2), mes('2026-12-01')]);
    expect(r.texto).toBe('2 semanas, de 07/12/2026 a 20/12/2026; 1 mês, de 01/12/2026 a 31/12/2026');
    expect(r.total).toBe(3);
  });

  it('sem períodos', () => {
    const r = resumirPeriodos([]);
    expect(r.total).toBe(0);
    expect(r.texto).toBe('Nenhum período de temas na planilha');
  });

  it('planilha com 3 linhas em dias diferentes da mesma semana vira 1 semana (junto com a normalização)', async () => {
    const file = createMockExcelFile([], [
      ['2026-12-07', '', 'semana', 'Periodontia', 'Cirurgia'],
      ['2026-12-09', '', 'semana', 'Endodontia', 'Canal'],
      ['2026-12-11', '', 'semana', 'Dentística', 'Resina'],
    ]);
    const parsed = await parseCronogramaExcel(file);
    const doTeste = parsed.timelines.filter((t) => t.period_start !== '2026-09-21');
    expect(doTeste).toHaveLength(3);
    expect(resumirPeriodos(doTeste).texto).toBe('1 semana, de 07/12/2026 a 13/12/2026');
  });

  it('buildImportPreview devolve número de períodos distintos e o texto do resumo', () => {
    const validated = {
      tasks: [],
      timelines: [
        { period_type: 'week' as const, period_start: '2026-12-07', discipline: 'Periodontia', topic: 'A' },
        { period_type: 'week' as const, period_start: '2026-12-07', discipline: 'Endodontia', topic: 'B' },
        { period_type: 'week' as const, period_start: '2026-12-14', discipline: 'Periodontia', topic: 'C' },
      ],
      blocks: [], warnings: [], errors: [],
      topicMatches: new Map(), topicMisses: [],
    };
    const preview = buildImportPreview(validated);
    expect(preview.timelineCount).toBe(3);
    expect(preview.periodCount).toBe(2);
    expect(preview.periodSummary).toBe('2 semanas, de 07/12/2026 a 20/12/2026');
  });
});

describe('descreverContagem: o que a importação fez, em português', () => {
  it('feminino (tarefas): novas e atualizadas, no singular e no plural', () => {
    expect(descreverContagem(3, 1, 0, 'f')).toBe('3 novas, 1 atualizada');
    expect(descreverContagem(1, 2, 0, 'f')).toBe('1 nova, 2 atualizadas');
  });

  it('masculino (períodos e blocos): novos e atualizados', () => {
    expect(descreverContagem(12, 3, 0, 'm')).toBe('12 novos, 3 atualizados');
    expect(descreverContagem(1, 1, 0, 'm')).toBe('1 novo, 1 atualizado');
  });

  it('itens iguais ao que já existia aparecem como "sem mudança"', () => {
    expect(descreverContagem(0, 0, 4, 'm')).toBe('4 sem mudança');
    expect(descreverContagem(2, 0, 1, 'f')).toBe('2 novas, 1 sem mudança');
  });

  it('tudo zero', () => {
    expect(descreverContagem(0, 0, 0, 'm')).toBe('nenhum');
  });
});

describe('topicoRepeteDisciplina', () => {
  it('detecta tópico igual à disciplina, ignorando maiúsculas e acentos', () => {
    expect(topicoRepeteDisciplina('Periodontia', 'Periodontia')).toBe(true);
    expect(topicoRepeteDisciplina('  periodontia ', 'Periodontia')).toBe(true);
    expect(topicoRepeteDisciplina('Emergencias', 'Emergências')).toBe(true);
  });
  it('não mexe em tópicos de verdade nem em tópico vazio', () => {
    expect(topicoRepeteDisciplina('Lei 8080', 'SUS')).toBe(false);
    expect(topicoRepeteDisciplina('Trauma dentoalveolar', 'Traumatologia bucomaxilofacial')).toBe(false);
    expect(topicoRepeteDisciplina('', 'SUS')).toBe(false);
  });
});
