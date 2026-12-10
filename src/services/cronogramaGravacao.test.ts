// Testa a gravação do cronograma usando as funções reais do studyPlanService
// sobre um banco "de mentira" na memória (no lugar do RxDB).
import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/db", () => ({ getDb: vi.fn() }));
vi.mock("./queueService", () => ({ enqueueOperation: vi.fn(async () => undefined) }));

import { getDb } from "@/lib/db";
import { gravarCronograma } from "./cronogramaGravacao";
import type { ValidationResult } from "./cronogramaImporter";
import { normalizarNome } from "./conteudoSugestaoService";

type Registro = Record<string, unknown>;
type Seletor = Record<string, unknown>;

/** Confere se um registro bate com um seletor simples do RxDB ({ campo: valor } ou { campo: { $ne: valor } }). */
function bate(reg: Registro, selector: Seletor = {}): boolean {
  return Object.entries(selector).every(([campo, esperado]) => {
    if (esperado && typeof esperado === "object" && "$ne" in esperado) {
      return reg[campo] !== (esperado as { $ne: unknown }).$ne;
    }
    return reg[campo] === esperado;
  });
}

function criarColecao(registros: Registro[]) {
  const doc = (reg: Registro) => ({
    toJSON: () => ({ ...reg }),
    patch: async (dados: Registro) => {
      Object.assign(reg, dados);
    },
  });
  return {
    registros,
    find: ({ selector }: { selector?: Seletor } = {}) => ({
      exec: async () => registros.filter((r) => bate(r, selector)).map(doc),
    }),
    // Como no RxDB: findOne("id") busca pela chave primária; findOne({ selector }) filtra.
    findOne: (arg: string | { selector?: Seletor } = {}) => ({
      exec: async () => {
        const selector: Seletor | undefined = typeof arg === "string" ? { id: arg } : arg.selector;
        const r = registros.find((x) => bate(x, selector));
        return r ? doc(r) : null;
      },
    }),
    insert: async (novo: Registro) => {
      registros.push({ ...novo });
    },
  };
}

function criarBanco(
  inicial: { tarefas?: Registro[]; blocos?: Registro[]; periodos?: Registro[] } = {},
) {
  return {
    study_tasks: criarColecao(inicial.tarefas ?? []),
    study_weekly_blocks: criarColecao(inicial.blocos ?? []),
    study_theme_timelines: criarColecao(inicial.periodos ?? []),
  };
}

const USER = "user-1";
const HOJE = "2026-12-10";
const opcoes = {
  userId: USER,
  hoje: HOJE,
  buscarTopicoId: () => undefined,
  normalizarNome,
};

/** Um arquivo já validado, com estudo, pausa, almoço e uma tarefa da aba Tarefas. */
function arquivoValidado(): Pick<
  ValidationResult,
  "tasks" | "timelines" | "blocks" | "topicMatches"
> {
  return {
    tasks: [
      {
        name: "Teoria",
        activity_type: "theory",
        duration_min: 90,
        color: "#3B82F6",
        theme_rule: "period",
      },
    ],
    timelines: [
      {
        period_type: "week",
        period_start: "2026-12-07",
        discipline: "Odontologia",
        topic: "Endodontia",
      },
      {
        period_type: "week",
        period_start: "2026-12-07",
        discipline: "Odontologia",
        topic: "Periodontia",
      },
    ],
    blocks: [
      {
        weekday: 1,
        start_time: "08:00:00",
        end_time: "10:00:00",
        discipline: "Odontologia",
        activity_type: "theory",
      },
      {
        weekday: 1,
        start_time: "10:00:00",
        end_time: "10:15:00",
        discipline: "Pausa",
        activity_type: "break",
      },
      {
        weekday: 1,
        start_time: "12:00:00",
        end_time: "13:00:00",
        discipline: "Almoço",
        activity_type: "break",
      },
      {
        weekday: 2,
        start_time: "12:00:00",
        end_time: "13:00:00",
        discipline: "Almoço",
        activity_type: "break",
      },
      {
        weekday: 2,
        start_time: "17:30:00",
        end_time: "18:00:00",
        discipline: "Fechamento da tarde",
        activity_type: "review",
      },
    ],
    topicMatches: new Map(),
  };
}

describe("gravarCronograma", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => (k === "revisaflash_user_id" ? USER : null),
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('Pausa e Almoço viram tarefas com nome simples e regra de tema "nenhum"', async () => {
    const banco = criarBanco();
    vi.mocked(getDb).mockResolvedValue(banco as never);

    await gravarCronograma(arquivoValidado(), opcoes);

    const porNome = (n: string) => banco.study_tasks.registros.find((t) => t.name === n);
    expect(porNome("Pausa")).toMatchObject({ activity_type: "break", theme_rule: "none" });
    expect(porNome("Almoço")).toMatchObject({ activity_type: "break", theme_rule: "none" });
    expect(porNome("Odontologia - Teoria")).toMatchObject({ theme_rule: "period" });
    expect(porNome("Fechamento da tarde - Revisão")).toBeDefined();
    expect(porNome("Pausa - Almoço")).toBeUndefined();
    // Almoço aparece em 2 dias, mas é UMA tarefa só, com 2 blocos
    const almoco = porNome("Almoço")!;
    expect(banco.study_weekly_blocks.registros.filter((b) => b.task_id === almoco.id)).toHaveLength(
      2,
    );
  });

  it("importar o mesmo arquivo duas vezes não duplica tarefas, blocos nem períodos", async () => {
    const banco = criarBanco();
    vi.mocked(getDb).mockResolvedValue(banco as never);

    const primeira = await gravarCronograma(arquivoValidado(), opcoes);
    expect(primeira.tarefas.criadas).toBe(5); // Teoria, Odontologia - Teoria, Pausa, Almoço, Fechamento da tarde - Revisão
    expect(primeira.blocos.criados).toBe(5);
    expect(primeira.periodos.criados).toBe(1); // 2 tópicos na mesma semana = 1 período

    const tarefasDepois1 = banco.study_tasks.registros.length;
    const blocosDepois1 = banco.study_weekly_blocks.registros.length;
    const periodosDepois1 = banco.study_theme_timelines.registros.length;

    // Segunda importação, um minuto depois
    vi.setSystemTime(new Date("2026-12-10T12:01:00Z"));
    const segunda = await gravarCronograma(arquivoValidado(), opcoes);

    expect(segunda.tarefas.criadas).toBe(0);
    expect(segunda.blocos.criados).toBe(0);
    expect(segunda.periodos.criados).toBe(0);
    expect(segunda.blocos.atualizados).toBe(0);
    expect(banco.study_tasks.registros).toHaveLength(tarefasDepois1);
    expect(banco.study_weekly_blocks.registros).toHaveLength(blocosDepois1);
    expect(banco.study_theme_timelines.registros).toHaveLength(periodosDepois1);
    expect(banco.study_theme_timelines.registros[0].themes).toEqual(["Endodontia", "Periodontia"]);
  });

  it("importar de novo em outro dia também não duplica os blocos", async () => {
    const banco = criarBanco();
    vi.mocked(getDb).mockResolvedValue(banco as never);

    await gravarCronograma(arquivoValidado(), opcoes);
    const segunda = await gravarCronograma(arquivoValidado(), { ...opcoes, hoje: "2026-12-20" });

    expect(segunda.blocos.criados).toBe(0);
    expect(banco.study_weekly_blocks.registros).toHaveLength(5);
  });

  it('mesma pausa com durações diferentes: não duplica, mas o contador mostra "atualizada"', async () => {
    const banco = criarBanco();
    vi.mocked(getDb).mockResolvedValue(banco as never);
    const arquivo = arquivoValidado();
    arquivo.blocks = [
      {
        weekday: 1,
        start_time: "12:00:00",
        end_time: "13:00:00",
        discipline: "Almoço",
        activity_type: "break",
      },
      {
        weekday: 2,
        start_time: "12:00:00",
        end_time: "13:30:00",
        discipline: "Almoço",
        activity_type: "break",
      },
    ];

    await gravarCronograma(arquivo, opcoes);
    const segunda = await gravarCronograma(arquivo, opcoes);

    expect(banco.study_tasks.registros.filter((t) => t.name === "Almoço")).toHaveLength(1);
    expect(segunda.tarefas.criadas).toBe(0);
    expect(segunda.blocos.criados).toBe(0);
    expect(segunda.tarefas.atualizadas).toBeGreaterThan(0); // só o contador; nada é duplicado
  });

  it.each(["Pausa - Almoço", "Break - Almoço"])(
    'tarefa antiga "%s" é renomeada para "Almoço" e o bloco dela é reaproveitado',
    async (nomeAntigo) => {
      const tarefaAntiga = {
        id: "antiga-1",
        user_id: USER,
        name: nomeAntigo,
        activity_type: "break",
        default_duration_min: 60,
        color: "#3B82F6",
        theme_rule: "period",
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-11-01T00:00:00Z",
        isDeleted: false,
      };
      const blocoAntigo = {
        id: "bloco-1",
        user_id: USER,
        task_id: "antiga-1",
        weekday: 1,
        start_time: "12:00",
        end_time: "13:00",
        effective_from: "2026-11-01",
        effective_until: null,
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-11-01T00:00:00Z",
        isDeleted: false,
      };
      const banco = criarBanco({ tarefas: [tarefaAntiga], blocos: [blocoAntigo] });
      vi.mocked(getDb).mockResolvedValue(banco as never);

      const arquivo = arquivoValidado();
      arquivo.tasks = [];
      arquivo.blocks = [
        {
          weekday: 1,
          start_time: "12:00:00",
          end_time: "13:00:00",
          discipline: "Almoço",
          activity_type: "break",
        },
      ];
      const c = await gravarCronograma(arquivo, opcoes);

      expect(banco.study_tasks.registros).toHaveLength(1);
      expect(banco.study_tasks.registros[0]).toMatchObject({
        id: "antiga-1",
        name: "Almoço",
        theme_rule: "none",
      });
      expect(c.tarefas.criadas).toBe(0);
      expect(c.blocos.criados).toBe(0);
      expect(banco.study_weekly_blocks.registros).toHaveLength(1);
    },
  );

  it('se "Almoço" já existe, a antiga "Pausa - Almoço" fica como está (nada é apagado)', async () => {
    const base = {
      user_id: USER,
      activity_type: "break",
      default_duration_min: 60,
      color: "#3B82F6",
      theme_rule: "none",
      created_at: "2026-11-01T00:00:00Z",
      updated_at: "2026-11-01T00:00:00Z",
      isDeleted: false,
    };
    const banco = criarBanco({
      tarefas: [
        { ...base, id: "nova", name: "Almoço" },
        { ...base, id: "antiga", name: "Pausa - Almoço" },
      ],
    });
    vi.mocked(getDb).mockResolvedValue(banco as never);

    const arquivo = arquivoValidado();
    arquivo.tasks = [];
    arquivo.blocks = [
      {
        weekday: 1,
        start_time: "12:00:00",
        end_time: "13:00:00",
        discipline: "Almoço",
        activity_type: "break",
      },
    ];
    await gravarCronograma(arquivo, opcoes);

    expect(banco.study_tasks.registros.map((t) => t.name).sort()).toEqual([
      "Almoço",
      "Pausa - Almoço",
    ]);
    expect(banco.study_weekly_blocks.registros[0].task_id).toBe("nova");
  });

  it.each([
    ["Teoria - Informática", "theory", "Informática", "Informática - Teoria"],
    ["Theory - Informática", "theory", "Informática", "Informática - Teoria"],
    ["Revisão - Revisão", "review", "Revisão", "Revisão"],
    ["Simulado - Simulado", "exam", "Simulado", "Simulado"],
  ])(
    'tarefa antiga "%s" é renomeada (não duplica) ao reimportar',
    async (nomeAntigo, atividade, disciplina, nomeNovo) => {
      const banco = criarBanco({
        tarefas: [
          {
            id: "antiga-1",
            user_id: USER,
            name: nomeAntigo,
            activity_type: atividade,
            default_duration_min: 60,
            color: "#3B82F6",
            theme_rule: "period",
            created_at: "2026-11-01T00:00:00Z",
            updated_at: "2026-11-01T00:00:00Z",
            isDeleted: false,
          },
        ],
      });
      vi.mocked(getDb).mockResolvedValue(banco as never);

      const arquivo = arquivoValidado();
      arquivo.tasks = [];
      arquivo.blocks = [
        {
          weekday: 2,
          start_time: "08:00:00",
          end_time: "09:00:00",
          discipline: disciplina,
          activity_type: atividade,
        },
      ];
      const c = await gravarCronograma(arquivo, opcoes);

      expect(banco.study_tasks.registros).toHaveLength(1);
      expect(banco.study_tasks.registros[0]).toMatchObject({ id: "antiga-1", name: nomeNovo });
      expect(c.tarefas.criadas).toBe(0);
    },
  );
});

describe("gravarCronograma: aba Temas sem Tópico e com atividades", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => (k === "revisaflash_user_id" ? USER : null),
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("sem Tópico o tema da semana é a disciplina; revisão e simulado entram só como texto, sem ligar a tópico", async () => {
    const banco = criarBanco();
    vi.mocked(getDb).mockResolvedValue(banco as never);

    await gravarCronograma(
      {
        tasks: [],
        blocks: [],
        topicMatches: new Map([["Simulado final SUS/EBSERH", "id-que-nao-deve-ser-usado"]]),
        timelines: [
          { period_type: "week", period_start: "2026-12-14", discipline: "Periodontia" },
          { period_type: "week", period_start: "2026-12-14", discipline: "SUS", topic: "Simulado final SUS/EBSERH" },
          { period_type: "week", period_start: "2026-12-14", discipline: "Revisão geral da semana" },
        ],
      },
      { ...opcoes, buscarTopicoId: () => "id-que-nao-deve-ser-usado" },
    );

    const periodo = banco.study_theme_timelines.registros[0];
    expect(banco.study_theme_timelines.registros).toHaveLength(1);
    expect(periodo.themes).toEqual(["Periodontia", "Simulado final SUS/EBSERH", "Revisão geral da semana"]);
    expect(periodo.topic_ids ?? []).toEqual([]);
  });
});
