// Usa os assuntos e quantidades reais de Português (consulta de 08/12/2026).
import { describe, it, expect } from "vitest";
import { montarArvoreFiltro, type NoFiltro } from "@/utils/montarArvoreFiltro";
import { organizarPortuguesComoTec } from "@/utils/arvoreTecPortugues";
import { caminhosDaSelecao, chaveDe } from "@/utils/filtroBanco";

const LP = "Língua Portuguesa (Português)";
const REAIS: [string, string, number][] = [
  ["Língua Portuguesa (Português)", "Adjetivo", 127],
  ["Língua Portuguesa (Português)", "Adjunto adnominal x Complemento Nominal", 87],
  ["Língua Portuguesa (Português)", "Advérbio", 63],
  ["Língua Portuguesa (Português)", "Artigo", 16],
  ["Língua Portuguesa (Português)", "Clareza e Correção", 98],
  [
    "Língua Portuguesa (Português)",
    "Coerência. Coesão (Anáfora, Catáfora, Uso dos Conectores - Pronomes Relativos, Conjunções, etc)",
    410,
  ],
  ["Língua Portuguesa (Português)", "Colocação Pronominal", 142],
  ["Língua Portuguesa (Português)", "Concordância (Verbal e Nominal)", 250],
  [
    "Língua Portuguesa (Português)",
    "Conjugação. Reconhecimento e Emprego dos Modos e Tempos Verbais",
    160,
  ],
  ["Língua Portuguesa (Português)", "Conjunção", 191],
  ["Língua Portuguesa (Português)", "Correlação Verbal", 7],
  [
    "Língua Portuguesa (Português)",
    "Fonética (Fonemas, Dígrafos, Encontros Consonantais, Vocálicos). Separação Silábica",
    135,
  ],
  ["Língua Portuguesa (Português)", "Interjeição", 1],
  ["Língua Portuguesa (Português)", "Interpretação de Textos (Compreensão)", 1088],
  ["Língua Portuguesa (Português)", "Locução Verbal", 6],
  ["Língua Portuguesa (Português)", "Numeral", 6],
  [
    "Língua Portuguesa (Português)",
    "Outras Questões de Português e Questões Mescladas (Interpretação de Textos ou Gramática)",
    3,
  ],
  ["Língua Portuguesa (Português)", "Outras Questões de Semântica", 1],
  ["Língua Portuguesa (Português)", "Paralelismo", 64],
  ["Língua Portuguesa (Português)", 'Partícula "Se"', 69],
  [
    "Língua Portuguesa (Português)",
    "Pontuação (Ponto, Vírgula, Travessão, Aspas, Parênteses, etc)",
    300,
  ],
  ["Língua Portuguesa (Português)", "Predicado", 24],
  ["Língua Portuguesa (Português)", "Preposição", 84],
  ["Língua Portuguesa (Português)", "Pronomes de Tratamento", 5],
  ["Língua Portuguesa (Português)", "Pronomes Demonstrativos", 21],
  ["Língua Portuguesa (Português)", "Pronomes Indefinidos", 7],
  ["Língua Portuguesa (Português)", "Pronomes Pessoais", 15],
  ["Língua Portuguesa (Português)", "Pronomes Possessivos", 10],
  ["Língua Portuguesa (Português)", "Pronomes Relativos", 28],
  ["Língua Portuguesa (Português)", "Questões Mescladas de Sintaxe", 28],
  ["Língua Portuguesa (Português)", "Questões Mescladas sobre Pronomes", 25],
  ["Língua Portuguesa (Português)", "Questões Variadas de Classe de Palavras", 62],
  ["Língua Portuguesa (Português)", "Questões Variadas de Verbo", 36],
  [
    "Língua Portuguesa (Português)",
    "Reescrita de Frases. Substituição de Palavras ou Trechos de Texto.",
    304,
  ],
  ["Língua Portuguesa (Português)", "Substantivo", 83],
  ["Língua Portuguesa (Português)", "Sujeito", 88],
  [
    "Língua Portuguesa (Português)",
    "Termos Acessórios (Adjunto Adnominal, Adjunto Adverbial e Aposto). Vocativo",
    85,
  ],
  ["Língua Portuguesa (Português)", "Tipologia e Gênero Textual", 538],
  ["Língua Portuguesa (Português)", "Tipos de Discurso (Direto, Indireto e Indireto Livre)", 53],
  [
    "Língua Portuguesa (Português)",
    "Transitividade Verbal e Termos Integrantes (Objeto Direto e Indireto, Complemento Nominal e Agente da Passiva)",
    106,
  ],
  ["Língua Portuguesa (Português)", 'Vocábulo "Como"', 19],
  ["Língua Portuguesa (Português)", 'Vocábulo "Que"', 93],
  ["Língua Portuguesa (Português)", "Vozes (Voz Passiva e Voz Ativa)", 147],
  ["Linguagem", "Elementos da Comunicação e Funções da Lingua...", 125],
  ["Linguagem", "Figuras de Linguagem", 139],
  ["Linguagem", "Linguagem Formal e Informal", 65],
  ["Linguagem", "Variações da Linguagem: Não Verbal, Regional, H...", 86],
  ["Linguagem", "Vícios de Linguagem (Pleonasmo, Ambiguidade, ...", 52],
  ["Morfologia", "Formação e Estrutura das Palavras", 75],
  ["Ortografia", "Acentuação", 167],
  ["Ortografia", "Convenções de Escrita (Itálico, Siglas, etc)", 15],
  ["Ortografia", "Fatos da Língua Portuguesa (Porque, Por Que, Po...", 97],
  ["Ortografia", "Inicial Maiúscula", 1],
  ["Ortografia", "Ortografia - Casos Gerais e Emprego das Letras", 83],
  ["Ortografia", "Questões Mescladas de Ortografia", 3],
  ["Ortografia", "Uso do Hífen", 33],
  ["Regência", "Crase", 161],
  ["Regência", "Regência Nominal e Verbal (Casos Gerais)", 138],
  ["Semântica", "Denotação e Conotação", 76],
  ["Semântica", "Homônimos e Parônimos", 44],
  ["Semântica", "Ordenação de Parágrafos", 6],
  ["Semântica", "Polissemia", 34],
  ["Semântica", "Significação de Vocábulo e Expressões", 278],
  ["Semântica", "Sinônimos e Antônimos", 109],
  ["Sintaxe", "Frase, Oração e Período", 69],
  ["Sintaxe", "Função Sintática dos Pronomes Pessoais Átonos...", 24],
  ["Sintaxe", "Funções Sintáticas dos Pronomes Relativos", 14],
  ["Sintaxe", "Orações Coordenadas", 36],
  ["Sintaxe", "Orações Reduzidas", 71],
  ["Sintaxe", "Orações Subordinadas Adjetivas", 60],
  ["Sintaxe", "Orações Subordinadas Adverbiais", 88],
  ["Sintaxe", "Orações Subordinadas Substantivas", 67],
];

const montar = (extra: [string, string, number][] = []) =>
  organizarPortuguesComoTec(
    montarArvoreFiltro(
      [...REAIS, ...extra].map(([materia, assunto, qtd]) => ({
        disciplina: LP,
        materia,
        assunto,
        qtd,
      })),
      [],
    ),
  );
const arvore = montar();
const no = (...nomes: string[]): NoFiltro => {
  let lista = arvore;
  let achado: NoFiltro | undefined;
  for (const n of nomes) {
    achado = lista.find((x) => x.nome === n);
    lista = achado?.filhos ?? [];
  }
  if (!achado) throw new Error(`não achei ${nomes.join(" > ")}`);
  return achado;
};

describe("Português como no Tec", () => {
  it("segue a ordem do Tec, sem sobras", () => {
    const nomes = no(LP).filhos.map((f) => f.nome.split(" (")[0]);
    expect(nomes.slice(0, 7)).toEqual([
      "Ortografia",
      "Fonética",
      "Morfologia",
      "Colocação Pronominal",
      "Semântica",
      "Sintaxe",
      "Pontuação",
    ]);
    expect(nomes).toHaveLength(22);
  });
  it("soma as quantidades certas", () => {
    expect(no(LP).qtd).toBe(7301);
    expect(no(LP).filhos.reduce((s, f) => s + f.qtd, 0)).toBe(7301);
    expect(no(LP, "Morfologia").qtd).toBe(1028);
    expect(no(LP, "Morfologia", "Classes de Palavras", "Verbo").qtd).toBe(209);
    expect(no(LP, "Sintaxe").qtd).toBe(847);
    expect(no(LP, "Sintaxe", "Funções Sintáticas", "Termos Essenciais da Oração").qtd).toBe(112);
  });
  it("manda ao servidor os pares gravados no banco, inclusive no 5º nível", () => {
    const chave = chaveDe([LP, "Morfologia", "Classes de Palavras", "Verbo", "Locução Verbal"]);
    expect(caminhosDaSelecao([chave], arvore)).toEqual([
      { disciplina: LP, assunto: LP, subassunto: "Locução Verbal" },
    ]);
    expect(caminhosDaSelecao([chaveDe([LP, "Morfologia"])], arvore)).toHaveLength(
      no(LP, "Morfologia").reais!.length,
    );
    expect(caminhosDaSelecao([chaveDe([LP])], arvore)).toEqual([
      { disciplina: LP, assunto: null, subassunto: null },
    ]);
  });
  it("não esconde item desconhecido nem transforma item sumido em 'todas'", () => {
    const nova = montar([["Assunto Novo", "Item Novo", 3]]);
    expect(nova[0].filhos.at(-1)?.nome).toBe("Assunto Novo");
    const sumiu = chaveDe([LP, "a", "b", "c"]);
    expect(caminhosDaSelecao([sumiu], arvore)).toHaveLength(1);
  });
});

describe("Transitividade Verbal (questões do Gran)", () => {
  it("aparece dentro de Morfologia > Classes de Palavras > Verbo", () => {
    const d = "Língua Portuguesa (Português)";
    const [pt] = organizarPortuguesComoTec(
      montarArvoreFiltro(
        [{ disciplina: d, materia: "Morfologia", assunto: "Transitividade Verbal", qtd: 19 }],
        [],
      ),
    );
    let no = pt;
    for (const nome of ["Morfologia", "Classes de Palavras", "Verbo", "Transitividade Verbal"]) {
      no = no.filhos.find((f) => f.nome === nome)!;
      expect(no?.nome).toBe(nome);
    }
    expect(no.qtd).toBe(19);
  });
});
