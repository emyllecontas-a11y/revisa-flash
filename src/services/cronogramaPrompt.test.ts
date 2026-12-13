import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import {
  CRONOGRAMA_IMPORT_PROMPT,
  montarPromptCronograma,
  nomesDisciplinasParaPrompt,
} from "./cronogramaPrompt";
import { parseCronogramaExcel, validateCronograma } from "./cronogramaImporter";

vi.mock("@/lib/db", () => ({
  getDb: vi.fn(async () => ({
    topics: { find: () => ({ exec: async () => [] }) },
  })),
}));

const INGLES = /\b(theory|questions|review|cards|exam|break|other|period|all|none)\b/i;

describe("nomesDisciplinasParaPrompt: lista das disciplinas para o prompt", () => {
  it("tira repetidas (maiúsculas, acentos e espaços não importam) e põe em ordem alfabética", () => {
    expect(
      nomesDisciplinasParaPrompt([
        "Periodontia",
        "Cirurgia",
        "periodontia",
        "  Patologia   oral ",
        "Patologia Oral",
        "Ética",
        "Etica",
        "",
        null,
      ]),
    ).toEqual(["Cirurgia", "Ética", "Patologia oral", "Periodontia"]);
  });

  it("nunca inclui os grupos Odontologia e SUS/EBSERH, mas mantém SUS e EBSERH", () => {
    expect(
      nomesDisciplinasParaPrompt(["Odontologia", "SUS/EBSERH", "sus e ebserh", "SUS", "EBSERH"]),
    ).toEqual(["EBSERH", "SUS"]);
  });
});

describe("montarPromptCronograma: com as disciplinas reais", () => {
  const prompt = montarPromptCronograma([
    "Periodontia",
    "Cirurgia",
    "Odontologia",
    "Legislação EBSERH",
  ]);

  it("lista as disciplinas, uma por linha, e manda usar SOMENTE estes nomes", () => {
    expect(prompt).toContain("use SOMENTE estes nomes de disciplina");
    expect(prompt).toContain("- Cirurgia\n- Legislação EBSERH\n- Periodontia");
  });

  it("não lista o grupo Odontologia como disciplina", () => {
    expect(prompt).not.toMatch(/^- Odontologia$/m);
  });

  it("pede para não inventar nome e separar o que não encaixar", () => {
    expect(prompt).toContain("NÃO o tire da tabela");
    expect(prompt).toContain("com o nome exatamente como está no meu cronograma");
    expect(prompt).toContain("é uma disciplina nova");
  });

  it("não manda mais jogar assunto numa lista \"Assuntos sem disciplina\"", () => {
    expect(prompt).not.toContain("Assuntos sem disciplina");
  });
});

describe("montarPromptCronograma: sem disciplinas cadastradas", () => {
  it("sai sem lista e explica isso para a IA", () => {
    const prompt = montarPromptCronograma([]);
    expect(prompt).toContain("Ainda não tenho disciplinas cadastradas");
    expect(prompt).not.toContain("use SOMENTE estes nomes");
    expect(CRONOGRAMA_IMPORT_PROMPT).toBe(prompt);
  });
});

describe.each([
  ["com disciplinas", montarPromptCronograma(["Periodontia"])],
  ["sem disciplinas", montarPromptCronograma([])],
])("regras do prompt (%s)", (_nome, prompt) => {
  it("usa só as palavras em português para atividade e regra de tema", () => {
    for (const palavra of [
      "Teoria",
      "Questões",
      "Revisão",
      "Flashcards",
      "Simulado",
      "Pausa",
      "Outro",
      "do período",
      "todos",
      "nenhum",
    ]) {
      expect(prompt).toContain(palavra);
    }
    expect(prompt).not.toMatch(INGLES);
  });

  it("pede para responder tudo em português", () => {
    expect(prompt).toContain("Responda tudo em português");
  });

  it("diz que Odontologia e SUS/EBSERH são grupos, não disciplinas", () => {
    expect(prompt).toContain("Odontologia e SUS/EBSERH são grupos, NÃO são disciplinas");
  });

  it("separa Rotina de Temas: Odontologia/SUS/EBSERH são permitidos na Rotina e proibidos só nos Temas", () => {
    expect(prompt).toContain('NÃO são disciplinas na aba "Temas"');
    expect(prompt).toContain('Na aba "Rotina" é diferente');
    expect(prompt).toContain('"Odontologia", "SUS" e "EBSERH" SÃO permitidos na coluna Disciplina');
    expect(prompt).toContain('Nunca deixe a coluna Disciplina vazia na aba "Rotina"');
    expect(prompt).not.toContain('Nunca escreva "Odontologia", "SUS/EBSERH" ou "SUS e EBSERH" na coluna Disciplina: use');
  });

  it("diz que a semana começa na segunda-feira e o mês no dia 1", () => {
    expect(prompt).toContain("As semanas começam na segunda-feira");
    expect(prompt).toContain("Um mês começa no dia 1");
    expect(prompt).toContain("2026-09-01 | 2026-09-30 | mês");
  });

  it("diz que pausa, almoço e fechamentos são blocos da Rotina, não disciplinas", () => {
    expect(prompt).toContain(
      'Pausa, almoço e fechamentos (fechamento da manhã, da tarde, do dia) são blocos da aba "Rotina" e NÃO são disciplinas',
    );
  });

  it("diz que revisão e simulado vão no tema", () => {
    expect(prompt).toContain("Revisão e simulado vão no tema");
  });

  it("todos os exemplos de semana começam numa segunda-feira", () => {
    const inicios = [...prompt.matchAll(/(\d{4}-\d{2}-\d{2}) \| \d{4}-\d{2}-\d{2} \| semana/g)].map(
      (m) => m[1],
    );
    expect(inicios.length).toBeGreaterThan(0);
    for (const d of inicios) {
      expect(new Date(`${d}T12:00:00`).getDay()).toBe(1);
    }
  });
});

// ---------------------------------------------------------------------------
// Template oficial (public/templates/cronograma-template.xlsx)
// ---------------------------------------------------------------------------

const CAMINHO_TEMPLATE = resolve(__dirname, "../../public/templates/cronograma-template.xlsx");
const bytesTemplate = readFileSync(CAMINHO_TEMPLATE);
const wbTemplate = XLSX.read(bytesTemplate, { type: "buffer" });

function textoDaAba(nome: string): string {
  const aba = wbTemplate.Sheets[nome];
  return XLSX.utils
    .sheet_to_json<unknown[]>(aba, { header: 1, defval: "" })
    .map((linha) => linha.join(" | "))
    .join("\n");
}

/** Listas de opções (setinhas ▾) lidas direto do XML da aba. */
function listasDaAba(numero: number): string[] {
  const xml = lerXmlDoZip(`xl/worksheets/sheet${numero}.xml`);
  return [...xml.matchAll(/<formula1>([^<]*)<\/formula1>/g)].map((m) =>
    m[1]
      .replace(/&#(\d+);/g, (_t, n: string) => String.fromCharCode(Number(n)))
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, "&"),
  );
}

function lerXmlDoZip(caminho: string): string {
  const zip = XLSX.CFB.read(bytesTemplate, { type: "buffer" });
  const entrada = XLSX.CFB.find(zip, `/${caminho}`);
  if (!entrada?.content) throw new Error(`não achei ${caminho} no template`);
  return Buffer.from(entrada.content as Uint8Array).toString("utf8");
}

describe("prompt — regras do plano por disciplina", () => {
  const prompt = montarPromptCronograma(["Português", "Matemática"]);

  it("descreve a aba Aulas como opcional", () => {
    expect(prompt).toContain('ABA 4 — "Aulas"');
    expect(prompt).toContain("OPCIONAL");
  });

  it("manda escrever a disciplina da Rotina igual à da aba Temas", () => {
    expect(prompt).toContain('MESMO nome da aba "Temas"');
  });

  it("manda usar Teoria no bloco de estudo do conteúdo e explica o motivo", () => {
    expect(prompt).toContain("Teoria");
    expect(prompt).toContain("agenda as revisões");
  });

  it("avisa que o plano começa na menor data da aba Temas", () => {
    expect(prompt).toContain("menor data da aba");
  });
});

describe("template do cronograma", () => {
  it("tem as 5 abas na ordem certa (Aulas é a última e opcional)", () => {
    expect(wbTemplate.SheetNames).toEqual(["Como usar", "Rotina", "Temas", "Tarefas", "Aulas"]);
  });

  it("listas de opções em português (Atividade, Tipo, Regra de tema)", () => {
    const atividades = '"Teoria,Questões,Revisão,Flashcards,Simulado,Pausa,Outro"';
    expect(listasDaAba(2)).toContain(atividades); // Rotina → Atividade
    expect(listasDaAba(3)).toContain('"semana,mês"'); // Temas → Tipo
    expect(listasDaAba(4)).toContain(atividades); // Tarefas → Tipo
    expect(listasDaAba(4)).toContain('"do período,todos,nenhum"'); // Tarefas → Regra de tema
    for (const n of [2, 3, 4]) {
      for (const lista of listasDaAba(n)) expect(lista).not.toMatch(INGLES);
    }
  });

  it('aba "Como usar" explica grupos, segunda-feira, pausas e revisão/simulado', () => {
    const texto = textoDaAba("Como usar");
    expect(texto).toContain("Importador de Cronograma");
    expect(texto).toContain("5. Regras importantes");
    expect(texto).toContain("Odontologia e SUS/EBSERH");
    expect(texto).toContain("Não são disciplinas, são grupos");
    expect(texto).toContain("Começam na segunda-feira");
    expect(texto).toContain("São blocos da aba Rotina, não disciplinas");
    expect(texto).toContain("Revisão e simulado");
  });

  it("exemplos da aba Temas: semana começa na segunda e mês no dia 1", () => {
    const linhas = XLSX.utils
      .sheet_to_json<string[]>(wbTemplate.Sheets["Temas"], { header: 1, defval: "", raw: false })
      .slice(2)
      .filter((l) => l[0]);
    expect(linhas.length).toBeGreaterThan(0);
    for (const [inicio, , tipo] of linhas) {
      if (tipo === "semana") expect(new Date(`${inicio}T12:00:00`).getDay()).toBe(1);
      if (tipo === "mês") expect(inicio.endsWith("-01")).toBe(true);
    }
  });

  it("o template, do jeito que é baixado, passa pelo importador sem nenhum erro", async () => {
    const file = new File([bytesTemplate], "cronograma-template.xlsx");
    const parsed = await parseCronogramaExcel(file);
    expect(parsed.errors).toEqual([]);
    // As linhas de exemplo de Rotina e Temas são reconhecidas e ignoradas
    expect(parsed.blocks).toHaveLength(0);
    expect(parsed.timelines).toHaveLength(0);
    expect(parsed.warnings.filter((w) => w.includes("linha de exemplo do template"))).toHaveLength(
      4,
    );

    const validated = await validateCronograma(parsed, "u1");
    expect(validated.errors).toEqual([]);
  });

  it("manda deixar o Tópico em branco quando o cronograma só cita a disciplina", () => {
    const prompt = montarPromptCronograma(["Periodontia"]);
    expect(prompt).toContain("Tópico não é a disciplina");
    expect(prompt).toContain("Período fim (YYYY-MM-DD) | Tipo | Disciplina | Tópico (opcional)");
  });

  it("manda separar assuntos juntos e listar as dúvidas de separação", () => {
    const prompt = montarPromptCronograma(["SUS"]);
    expect(prompt).toContain('Cada linha da aba "Temas" é UM único tópico');
    expect(prompt).toContain("Dúvidas de separação");
  });
});
