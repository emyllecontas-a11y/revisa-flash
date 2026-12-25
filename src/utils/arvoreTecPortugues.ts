// src/utils/arvoreTecPortugues.ts
//
// Mostra Língua Portuguesa na mesma organização do Tec Concursos (até 5 níveis).
// É SÓ NA TELA: o banco não muda. O encaixe é feito pelo subassunto gravado, e
// cada item guarda em "reais" os pares assunto/subassunto que vão ao servidor.
import type { NoFiltro } from "@/utils/montarArvoreFiltro";
import type { CaminhoTopico } from "@/services/bancoQuestoesRemoto";

const DISCIPLINA = "Língua Portuguesa (Português)";

/** Texto = item. [nome, filhos] = pasta. A ordem é a do Tec. */
type Item = string | [string, Item[]];

const ARVORE_TEC: Item[] = [
  [
    "Ortografia",
    [
      "Ortografia - Casos Gerais e Emprego das Letras",
      "Fatos da Língua Portuguesa (Porque, Por Que, Po...",
      "Inicial Maiúscula",
      "Acentuação",
      "Uso do Hífen",
      "Convenções de Escrita (Itálico, Siglas, etc)",
      "Questões Mescladas de Ortografia",
    ],
  ],
  "Fonética (Fonemas, Dígrafos, Encontros Consonantais, Vocálicos). Separação Silábica",
  [
    "Morfologia",
    [
      "Formação e Estrutura das Palavras",
      [
        "Classes de Palavras",
        [
          "Artigo",
          "Substantivo",
          "Adjetivo",
          [
            "Verbo",
            [
              "Conjugação. Reconhecimento e Emprego dos Modos e Tempos Verbais",
              "Correlação Verbal",
              "Locução Verbal",
              "Transitividade Verbal",
              "Verbos de Ligação",
              "Questões Variadas de Verbo",
            ],
          ],
          [
            "Pronomes",
            [
              "Pronomes Pessoais",
              "Pronomes de Tratamento",
              "Pronomes Possessivos",
              "Pronomes Indefinidos",
              "Pronomes Interrogativos",
              "Pronomes Demonstrativos",
              "Pronomes Relativos",
              "Questões Mescladas sobre Pronomes",
            ],
          ],
          "Advérbio",
          "Numeral",
          "Preposição",
          "Conjunção",
          "Interjeição",
          "Questões Variadas de Classe de Palavras",
        ],
      ],
    ],
  ],
  "Colocação Pronominal",
  [
    "Semântica",
    [
      "Sinônimos e Antônimos",
      "Homônimos e Parônimos",
      "Denotação e Conotação",
      "Polissemia",
      "Ordenação de Parágrafos",
      "Significação de Vocábulo e Expressões",
      "Outras Questões de Semântica",
    ],
  ],
  [
    "Sintaxe",
    [
      "Frase, Oração e Período",
      [
        "Funções Sintáticas",
        [
          ["Termos Essenciais da Oração", ["Sujeito", "Predicado"]],
          "Transitividade Verbal e Termos Integrantes (Objeto Direto e Indireto, Complemento Nominal e Agente da Passiva)",
          "Termos Acessórios (Adjunto Adnominal, Adjunto Adverbial e Aposto). Vocativo",
          "Adjunto adnominal x Complemento Nominal",
        ],
      ],
      "Orações Coordenadas",
      "Orações Subordinadas Substantivas",
      "Orações Subordinadas Adjetivas",
      "Orações Subordinadas Adverbiais",
      "Orações Reduzidas",
      "Funções Sintáticas dos Pronomes Relativos",
      "Função Sintática dos Pronomes Pessoais Átonos...",
      "Questões Mescladas de Sintaxe",
    ],
  ],
  "Pontuação (Ponto, Vírgula, Travessão, Aspas, Parênteses, etc)",
  ["Regência", ["Regência Nominal e Verbal (Casos Gerais)", "Crase"]],
  "Concordância (Verbal e Nominal)",
  "Vozes (Voz Passiva e Voz Ativa)",
  "Coerência. Coesão (Anáfora, Catáfora, Uso dos Conectores - Pronomes Relativos, Conjunções, etc)",
  "Tipos de Discurso (Direto, Indireto e Indireto Livre)",
  [
    "Linguagem",
    [
      "Variações da Linguagem: Não Verbal, Regional, H...",
      "Linguagem Formal e Informal",
      "Figuras de Linguagem",
      "Vícios de Linguagem (Pleonasmo, Ambiguidade, ...",
      "Elementos da Comunicação e Funções da Lingua...",
    ],
  ],
  'Partícula "Se"',
  'Vocábulo "Como"',
  'Vocábulo "Que"',
  "Interpretação de Textos (Compreensão)",
  "Tipologia e Gênero Textual",
  "Paralelismo",
  "Reescrita de Frases. Substituição de Palavras ou Trechos de Texto.",
  "Clareza e Correção",
  "Outras Questões de Português e Questões Mescladas (Interpretação de Textos ou Gramática)",
  "Questões sem classificação de assunto",
];

function normalizar(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Mesmo nome, aceitando um dos lados cortado com "...". */
function mesmoNome(a: string, b: string): boolean {
  const x = normalizar(a);
  const y = normalizar(b);
  if (x === y) return true;
  const comeco = (s: string) => (s.endsWith("...") ? s.slice(0, -3).trim() : "");
  const cx = comeco(x);
  const cy = comeco(y);
  return (!!cx && y.startsWith(cx)) || (!!cy && x.startsWith(cy));
}

interface Rascunho {
  nome: string;
  filhos: Rascunho[];
  proprios: { caminho: CaminhoTopico; qtd: number }[];
}

const novo = (nome: string): Rascunho => ({ nome, filhos: [], proprios: [] });

function montarMolde(itens: Item[]): Rascunho[] {
  return itens.map((i) =>
    typeof i === "string" ? novo(i) : { ...novo(i[0]), filhos: montarMolde(i[1]) },
  );
}

function achar(nos: Rascunho[], nome: string, so?: "item" | "pasta"): Rascunho | undefined {
  for (const no of nos) {
    const ehPasta = no.filhos.length > 0;
    if ((!so || (so === "pasta") === ehPasta) && mesmoNome(no.nome, nome)) return no;
    const dentro = achar(no.filhos, nome, so);
    if (dentro) return dentro;
  }
  return undefined;
}

function filho(pai: Rascunho, nome: string): Rascunho {
  let no = pai.filhos.find((f) => mesmoNome(f.nome, nome));
  if (!no) {
    no = novo(nome);
    pai.filhos.push(no);
  }
  return no;
}

/** Descarta o que não tem questões e soma as quantidades de baixo para cima. */
function fechar(r: Rascunho): NoFiltro | null {
  const filhos = r.filhos.map(fechar).filter((n): n is NoFiltro => n !== null);
  const qtdPropria = r.proprios.reduce((s, p) => s + p.qtd, 0);
  const reaisProprios = r.proprios.map((p) => p.caminho);
  // Pasta que também tem questões "dela mesma": viram um item separado.
  if (filhos.length > 0 && qtdPropria > 0) {
    filhos.push({ nome: `Geral de ${r.nome}`, qtd: qtdPropria, filhos: [], reais: reaisProprios });
  }
  if (filhos.length === 0) {
    return qtdPropria > 0
      ? { nome: r.nome, qtd: qtdPropria, filhos: [], reais: reaisProprios }
      : null;
  }
  return {
    nome: r.nome,
    qtd: filhos.reduce((s, f) => s + f.qtd, 0),
    filhos,
    reais: filhos.flatMap((f) => f.reais ?? []),
  };
}

export function organizarPortuguesComoTec(arvore: NoFiltro[]): NoFiltro[] {
  return arvore.map((disciplina) => {
    if (!mesmoNome(disciplina.nome, DISCIPLINA)) return disciplina;

    const raiz: Rascunho = { ...novo(disciplina.nome), filhos: montarMolde(ARVORE_TEC) };
    for (const materia of disciplina.filhos) {
      for (const assunto of materia.filhos) {
        const sub = assunto.nome;
        let alvo = achar(raiz.filhos, sub, "item") ?? achar(raiz.filhos, sub, "pasta");
        if (!alvo && sub === "Geral") alvo = achar(raiz.filhos, materia.nome);
        if (!alvo) {
          // Item desconhecido (importação futura): continua visível, no fim.
          const solto = mesmoNome(materia.nome, DISCIPLINA) || materia.nome === "Geral";
          alvo = filho(solto ? raiz : filho(raiz, materia.nome), sub);
        }
        alvo.proprios.push({
          caminho: { disciplina: disciplina.nome, assunto: materia.nome, subassunto: sub },
          qtd: assunto.qtd,
        });
      }
    }

    const filhos = raiz.filhos.map(fechar).filter((n): n is NoFiltro => n !== null);
    // A disciplina inteira não leva "reais": o servidor filtra pelo nome dela.
    return { nome: disciplina.nome, qtd: disciplina.qtd, filhos };
  });
}
