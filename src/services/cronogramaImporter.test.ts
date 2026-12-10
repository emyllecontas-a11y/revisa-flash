import { vi, describe, it, expect, beforeEach } from 'vitest';
import * as XLSX from 'xlsx';
import {
  parseCronogramaExcel, validateCronograma, buildImportPreview,
  normalizarAtividade, normalizarRegraTema, montarNomeTarefa, montarNomeTarefaLegado,
} from './cronogramaImporter';
import { CRONOGRAMA_IMPORT_PROMPT } from './cronogramaPrompt';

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

  it('deve gerar warning para disciplina ausente', async () => {
    const file = createMockExcelFile([['Segunda', '07:15', '08:45', '', '', 'theory', '']]);
    const result = await parseCronogramaExcel(file);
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
  it('monta o nome em português: "Teoria - Anatomia"', () => {
    expect(montarNomeTarefa('theory', 'Anatomia')).toBe('Teoria - Anatomia');
    expect(montarNomeTarefa('questions', 'Anatomia')).toBe('Questões - Anatomia');
    expect(montarNomeTarefa('review', 'Anatomia')).toBe('Revisão - Anatomia');
    expect(montarNomeTarefa('cards', 'Anatomia')).toBe('Flashcards - Anatomia');
    expect(montarNomeTarefa('exam', 'Anatomia')).toBe('Simulado - Anatomia');
    expect(montarNomeTarefa('break', 'Anatomia')).toBe('Pausa - Anatomia');
    expect(montarNomeTarefa('other', 'Anatomia')).toBe('Outro - Anatomia');
  });

  it('o nome antigo (inglês) continua disponível só para achar tarefas já criadas', () => {
    expect(montarNomeTarefaLegado('theory', 'Anatomia')).toBe('Theory - Anatomia');
    expect(montarNomeTarefaLegado('cards', 'Anatomia')).toBe('Cards - Anatomia');
    expect(montarNomeTarefaLegado('theory', 'Anatomia')).not.toBe(montarNomeTarefa('theory', 'Anatomia'));
  });
});

describe('prompt de importação', () => {
  it('usa só as palavras em português para atividade e regra de tema', () => {
    for (const palavra of ['Teoria', 'Questões', 'Revisão', 'Flashcards', 'Simulado', 'Pausa', 'Outro', 'do período', 'todos', 'nenhum']) {
      expect(CRONOGRAMA_IMPORT_PROMPT).toContain(palavra);
    }
    expect(CRONOGRAMA_IMPORT_PROMPT).not.toMatch(/\b(theory|questions|review|cards|exam|break|other|period|all|none)\b/i);
  });

  it('pede para responder tudo em português', () => {
    expect(CRONOGRAMA_IMPORT_PROMPT).toContain('Responda tudo em português');
  });
});
