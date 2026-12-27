// Testa: aba "Aulas", início do plano, tema por disciplina na gravação e "Feita" → Conteúdo.
import { localDateStr } from '@/utils/date';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as XLSX from 'xlsx';

vi.mock('@/lib/db', () => ({ getDb: vi.fn() }));
vi.mock('./queueService', () => ({ enqueueOperation: vi.fn(async () => undefined) }));
const atualizarTopico = vi.fn(async () => undefined);
vi.mock('./topicService', () => ({ updateTopicStatusAndRevisions: (...a: unknown[]) => atualizarTopico(...(a as [])) }));

import { getDb } from '@/lib/db';
import { gravarCronograma } from './cronogramaGravacao';
import { parseCronogramaExcel, validateCronograma, buildImportPreview } from './cronogramaImporter';
import { sincronizarConteudoAoMarcarFeita, ajustarInicioDoPlano } from './studyPlanService';
import { normalizarNome } from './conteudoSugestaoService';

type Registro = Record<string, unknown>;

function bate(reg: Registro, selector: Record<string, unknown> = {}): boolean {
  return Object.entries(selector).every(([campo, esperado]) => {
    if (esperado && typeof esperado === 'object' && '$ne' in (esperado as object)) {
      return reg[campo] !== (esperado as { $ne: unknown }).$ne;
    }
    return reg[campo] === esperado;
  });
}
function colecao(registros: Registro[]) {
  const doc = (reg: Registro) => ({
    get: (k: string) => reg[k],
    toJSON: () => ({ ...reg }),
    patch: async (d: Registro) => { Object.assign(reg, d); },
  });
  return {
    registros,
    find: ({ selector }: { selector?: Record<string, unknown> } = {}) => ({
      exec: async () => registros.filter((r) => bate(r, selector)).map(doc),
    }),
    findOne: (arg: string | { selector?: Record<string, unknown> } = {}) => ({
      exec: async () => {
        const sel = typeof arg === 'string' ? { id: arg } : arg.selector;
        const r = registros.find((x) => bate(x, sel));
        return r ? doc(r) : null;
      },
    }),
    insert: async (n: Registro) => { registros.push({ ...n }); },
  };
}
function banco(inicial: Partial<Record<'tarefas' | 'blocos' | 'periodos' | 'aulas' | 'topicos', Registro[]>> = {}) {
  return {
    study_tasks: colecao(inicial.tarefas ?? []),
    study_weekly_blocks: colecao(inicial.blocos ?? []),
    study_theme_timelines: colecao(inicial.periodos ?? []),
    study_daily_lessons: colecao(inicial.aulas ?? []),
    topics: colecao(inicial.topicos ?? []),
    collections: { study_daily_lessons: true },
  };
}

const USER = 'user-1';
const opcoes = { userId: USER, hoje: '2026-12-12', buscarTopicoId: () => undefined, normalizarNome };

beforeEach(() => {
  atualizarTopico.mockClear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-17T12:00:00'));
  vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'revisaflash_user_id' ? USER : null) });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------- aba Aulas
function planilha(aulasRows?: unknown[][]): File {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['Instrução'], ['Dia', 'Início', 'Fim', 'Disciplina', 'Tópico', 'Atividade', 'Cor'],
    ['Segunda', '07:15', '08:45', 'Português', '', 'Teoria', '#3B82F6'],
  ]), 'Rotina');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['Instrução'], ['Período início', 'Período fim', 'Tipo', 'Disciplina', 'Tópico'],
    ['2026-12-14', '2026-12-20', 'semana', 'Português', 'Verbos'],
    ['2026-12-14', '2026-12-20', 'semana', 'Matemática', 'Frações'],
  ]), 'Temas');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Instrução'], ['Nome', 'Tipo', 'Duração', 'Cor', 'Regra']]), 'Tarefas');
  if (aulasRows) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
      ['Instrução'], ['Data', 'Disciplina', 'Tópico', 'O que assistir/fazer'], ...aulasRows,
    ]), 'Aulas');
  }
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new File([new Blob([out])], 'plano.xlsx');
}

describe('importador — aba Aulas e início do plano', () => {
  it('lê as aulas por dia', async () => {
    const r = await parseCronogramaExcel(planilha([
      ['2026-12-16', 'Português', 'Verbos', 'Tempos verbais'],
      ['2026-12-16', 'Matemática', 'Frações', 'Aula 1-6'],
    ]));
    expect(r.errors).toEqual([]);
    expect(r.aulas).toEqual([
      { date: '2026-12-16', discipline: 'Português', topic: 'Verbos', description: 'Tempos verbais' },
      { date: '2026-12-16', discipline: 'Matemática', topic: 'Frações', description: 'Aula 1-6' },
    ]);
  });

  it('planilha SEM a aba Aulas continua importando', async () => {
    const r = await parseCronogramaExcel(planilha());
    expect(r.errors).toEqual([]);
    expect(r.aulas).toEqual([]);
    expect(r.timelines).toHaveLength(2);
  });

  it('grupo na aba Aulas é erro; linha sem data vira aviso', async () => {
    const r = await parseCronogramaExcel(planilha([
      ['2026-12-16', 'Odontologia', 'Periodontia', 'x'],
      ['', 'Português', 'Verbos', 'y'],
    ]));
    expect(r.errors.some((e) => e.includes('aba Aulas') && e.includes('grupo'))).toBe(true);
    expect(r.warnings.some((w) => w.includes('aba Aulas'))).toBe(true);
  });

  it('o início do plano é a menor data da aba Temas e aparece no preview', async () => {
    vi.mocked(getDb).mockResolvedValue(banco() as never);
    const parsed = await parseCronogramaExcel(planilha([['2026-12-16', 'Português', 'Verbos', 'a']]));
    const validated = await validateCronograma(parsed, USER);
    expect(validated.inicioDoPlano).toBe('2026-12-14');
    const preview = buildImportPreview(validated);
    expect(preview.planStart).toBe('2026-12-14');
    expect(preview.lessonCount).toBe(1);
  });
});

// ---------------------------------------------------------------- gravação
const arquivo = () => ({
  tasks: [],
  timelines: [
    { period_type: 'week' as const, period_start: '2026-12-14', discipline: 'Português', topic: 'Verbos' },
    { period_type: 'week' as const, period_start: '2026-12-14', discipline: 'Matemática', topic: 'Frações' },
  ],
  blocks: [
    { weekday: 1, start_time: '07:15:00', end_time: '08:45:00', discipline: 'Português', activity_type: 'theory' },
    { weekday: 1, start_time: '09:00:00', end_time: '10:15:00', discipline: 'Matemática', activity_type: 'theory' },
    { weekday: 1, start_time: '12:00:00', end_time: '13:00:00', discipline: 'Almoço', activity_type: 'break' },
  ],
  aulas: [{ date: '2026-12-16', discipline: 'Português', topic: 'Verbos', description: 'Tempos verbais' }],
  inicioDoPlano: '2026-12-14',
  topicMatches: new Map<string, string>([['Verbos', 'id-verbos'], ['Frações', 'id-fracoes']]),
});

describe('gravação — tema por disciplina e início do plano', () => {
  it('guarda a disciplina de cada tema e a disciplina de cada tarefa', async () => {
    const b = banco();
    vi.mocked(getDb).mockResolvedValue(b as never);
    await gravarCronograma(arquivo(), opcoes);

    const periodo = b.study_theme_timelines.registros[0] as { entries: Array<Record<string, unknown>> };
    expect(periodo.entries).toEqual([
      { discipline: 'Português', topic: 'Verbos', topic_id: 'id-verbos' },
      { discipline: 'Matemática', topic: 'Frações', topic_id: 'id-fracoes' },
    ]);
    const t = (n: string) => b.study_tasks.registros.find((x) => x.name === n);
    expect(t('Português - Teoria')?.discipline).toBe('Português');
    expect(t('Matemática - Teoria')?.discipline).toBe('Matemática');
    expect(t('Almoço')?.discipline ?? null).toBeNull();
  });

  it('os blocos valem a partir do início do plano (14/12), não da data da importação', async () => {
    const b = banco();
    vi.mocked(getDb).mockResolvedValue(b as never);
    await gravarCronograma(arquivo(), opcoes);
    expect(b.study_weekly_blocks.registros.every((x) => x.effective_from === '2026-12-14')).toBe(true);
  });

  it('bloco antigo que começava antes do plano passa a começar no plano', async () => {
    const b = banco();
    vi.mocked(getDb).mockResolvedValue(b as never);
    await gravarCronograma(arquivo(), { ...opcoes, hoje: '2026-12-01' });
    // simula uma importação antiga: volta a data de início de um bloco
    (b.study_weekly_blocks.registros[0] as Registro).effective_from = '2026-12-07';
    const c = await gravarCronograma(arquivo(), opcoes);
    expect(c.ajusteInicio?.blocosAjustados).toBeGreaterThanOrEqual(1);
    expect(b.study_weekly_blocks.registros.every((x) => x.effective_from === '2026-12-14')).toBe(true);
    expect(b.study_weekly_blocks.registros).toHaveLength(3); // não duplicou
  });

  it('encerra blocos de uma rotina antiga (sem apagar) quando confirmado', async () => {
    const b = banco({
      tarefas: [{ id: 'velha', user_id: USER, name: 'Português - Teoria Velha', activity_type: 'theory', color: '#f00', theme_rule: 'period', default_duration_min: 90 }],
      blocos: [{ id: 'bv', user_id: USER, task_id: 'velha', weekday: 2, start_time: '07:00', end_time: '08:00', effective_from: '2026-12-07', effective_until: null }],
    });
    vi.mocked(getDb).mockResolvedValue(b as never);

    const semConfirmar = await gravarCronograma(arquivo(), opcoes);
    expect(semConfirmar.ajusteInicio?.blocosEncerrados).toBe(0);
    expect(b.study_weekly_blocks.registros.find((x) => x.id === 'bv')?.effective_until).toBeNull();

    const confirmado = await gravarCronograma(arquivo(), { ...opcoes, encerrarBlocosAntigos: true });
    expect(confirmado.ajusteInicio?.blocosEncerrados).toBe(1);
    const velho = b.study_weekly_blocks.registros.find((x) => x.id === 'bv')!;
    expect(velho.effective_until).toBe('2026-12-13');
    expect(velho.isDeleted).not.toBe(true);
  });

  it('grava as aulas por dia e importar de novo não duplica', async () => {
    const b = banco();
    vi.mocked(getDb).mockResolvedValue(b as never);
    const c1 = await gravarCronograma(arquivo(), opcoes);
    const c2 = await gravarCronograma(arquivo(), opcoes);
    expect(c1.aulas.criadas).toBe(1);
    expect(c2.aulas.puladas).toBe(1);
    expect(b.study_daily_lessons.registros).toHaveLength(1);
    expect(b.study_daily_lessons.registros[0]).toMatchObject({ topic_id: 'id-verbos', date: '2026-12-16' });
  });

  it('ajustarInicioDoPlano ignora bloco que já foi encerrado', async () => {
    const b = banco({
      blocos: [{ id: 'x', user_id: USER, task_id: 't', weekday: 1, start_time: '07:00', end_time: '08:00', effective_from: '2026-11-01', effective_until: '2026-11-30' }],
    });
    vi.mocked(getDb).mockResolvedValue(b as never);
    const r = await ajustarInicioDoPlano(USER, '2026-12-14', { idsBlocosDoArquivo: new Set(['x']) });
    expect(r).toEqual({ blocosAjustados: 0, blocosEncerrados: 0 });
  });
});

// ---------------------------------------------------------------- Feita → Conteúdo
const ocorrencia = (over: Record<string, unknown> = {}) => ({
  source_type: 'block' as const, source_id: 'b1', date: '2026-12-16', activityType: 'theory' as const,
  taskName: 'Português - Teoria', discipline: 'Português', topicId: 'id-verbos', topicIds: ['id-verbos'], ...over,
});
const lesson = (id: string, date: string, over: Record<string, unknown> = {}) => ({
  id, user_id: USER, date, discipline: 'Português', topic: 'Verbos', description: 'x', topic_id: 'id-verbos',
  created_at: '', updated_at: '', isDeleted: false, ...over,
});
const topico = (status: string) => ({ id: 'id-verbos', user_id: USER, name: 'Verbos', status, discipline_id: 'd1' });

describe('Feita → Conteúdo e revisões', () => {
  it('1ª aula do tópico: vai para "estudando" na data em que foi marcada como feita', async () => {
    vi.mocked(getDb).mockResolvedValue(banco({
      topicos: [topico('nao_estudado')],
      aulas: [lesson('a', '2026-12-16'), lesson('b', '2026-12-18')],
    }) as never);
    const r = await sincronizarConteudoAoMarcarFeita(USER, ocorrencia());
    expect(r.topicos).toEqual([{ topicId: 'id-verbos', nome: 'Verbos', status: 'estudando' }]);
    expect(atualizarTopico).toHaveBeenCalledWith('id-verbos', 'estudando', USER, localDateStr(new Date()));
  });

  it('última aula do tópico: vai para "revisado" (5 revisões)', async () => {
    vi.mocked(getDb).mockResolvedValue(banco({
      topicos: [topico('estudando')],
      aulas: [lesson('a', '2026-12-16'), lesson('b', '2026-12-17')],
    }) as never);
    const r = await sincronizarConteudoAoMarcarFeita(USER, ocorrencia({ date: '2026-12-17' }));
    expect(r.topicos[0].status).toBe('revisado');
    expect(atualizarTopico).toHaveBeenCalledWith('id-verbos', 'revisado', USER, '2026-12-17');
  });

  it('nunca retrocede o status', async () => {
    vi.mocked(getDb).mockResolvedValue(banco({
      topicos: [topico('revisado')],
      aulas: [lesson('a', '2026-12-16'), lesson('b', '2026-12-17')],
    }) as never);
    const r = await sincronizarConteudoAoMarcarFeita(USER, ocorrencia());
    expect(r.topicos).toEqual([]);
    expect(r.motivo).toBe('ja_estava_adiantado');
    expect(atualizarTopico).not.toHaveBeenCalled();
  });

  it('data de estudo nunca fica no futuro (marcou adiantado)', async () => {
    vi.mocked(getDb).mockResolvedValue(banco({
      topicos: [topico('nao_estudado')],
      aulas: [lesson('a', '2026-12-20'), lesson('b', '2026-12-22')],
    }) as never);
    await sincronizarConteudoAoMarcarFeita(USER, ocorrencia({ date: '2026-12-20' }));
    expect(atualizarTopico).toHaveBeenCalledWith('id-verbos', 'estudando', USER, '2026-12-17');
  });

  it('revisão, flashcards e simulado não mexem no Conteúdo', async () => {
    vi.mocked(getDb).mockResolvedValue(banco({ topicos: [topico('nao_estudado')], aulas: [lesson('a', '2026-12-16')] }) as never);
    for (const tipo of ['review', 'cards', 'exam', 'break', 'other'] as const) {
      const r = await sincronizarConteudoAoMarcarFeita(USER, ocorrencia({ activityType: tipo }));
      expect(r.motivo).toBe('nao_e_teoria');
    }
    expect(atualizarTopico).not.toHaveBeenCalled();
  });

  it('bloco de Questões em dia COM aula marcada conta como estudo do tópico', async () => {
    vi.mocked(getDb).mockResolvedValue(banco({
      topicos: [topico('nao_estudado')],
      aulas: [lesson('a', '2026-12-16'), lesson('b', '2026-12-18')],
    }) as never);
    const r = await sincronizarConteudoAoMarcarFeita(USER, ocorrencia({ activityType: 'questions' }));
    expect(r.topicos[0].status).toBe('estudando');
  });

  it('bloco de Questões em dia SEM aula marcada não mexe no Conteúdo', async () => {
    vi.mocked(getDb).mockResolvedValue(banco({ topicos: [topico('nao_estudado')], aulas: [lesson('a', '2026-12-18')] }) as never);
    const r = await sincronizarConteudoAoMarcarFeita(USER, ocorrencia({ activityType: 'questions' }));
    expect(r.topicos).toEqual([]);
    expect(atualizarTopico).not.toHaveBeenCalled();
  });

  it('sem aula do dia e com vários tópicos na semana: não chuta o tópico', async () => {
    vi.mocked(getDb).mockResolvedValue(banco({ topicos: [topico('nao_estudado')] }) as never);
    const r = await sincronizarConteudoAoMarcarFeita(USER, ocorrencia({ topicIds: ['a', 'b'], topicId: 'a' }));
    expect(r.motivo).toBe('varios_topicos');
    expect(atualizarTopico).not.toHaveBeenCalled();
  });

  it('sem aula do dia e com UM tópico na semana: marca "estudando"', async () => {
    vi.mocked(getDb).mockResolvedValue(banco({ topicos: [topico('nao_estudado')] }) as never);
    const r = await sincronizarConteudoAoMarcarFeita(USER, ocorrencia());
    expect(r.topicos[0].status).toBe('estudando');
  });

  it('sem tópico ligado: não faz nada', async () => {
    vi.mocked(getDb).mockResolvedValue(banco() as never);
    const r = await sincronizarConteudoAoMarcarFeita(USER, ocorrencia({ topicId: null, topicIds: [] }));
    expect(r.motivo).toBe('sem_topico');
  });
});
