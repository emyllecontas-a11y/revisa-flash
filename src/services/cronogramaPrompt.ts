// src/services/cronogramaPrompt.ts
// Prompt que o botão "Copiar prompt de IA" (importação de cronograma) coloca na área de transferência.
// Só texto: não mexe em banco nem em planilha, por isso pode ser testado sozinho.

import { ehGrupo, normalizarChave } from "@/lib/cronogramaApelidos";

/**
 * Organiza os nomes das disciplinas do app para o prompt:
 * tira vazios, repetidos (ignorando maiúsculas, acentos e espaços) e grupos
 * (Odontologia, SUS/EBSERH), e põe em ordem alfabética.
 */
export function nomesDisciplinasParaPrompt(nomes: readonly unknown[]): string[] {
  const porChave = new Map<string, string>();
  for (const bruto of nomes) {
    const nome = String(bruto ?? "")
      .trim()
      .replace(/\s+/g, " ");
    if (nome === "" || ehGrupo(nome)) continue;
    const chave = normalizarChave(nome);
    if (!porChave.has(chave)) porChave.set(chave, nome);
  }
  return [...porChave.values()].sort((a, b) =>
    a.localeCompare(b, "pt-BR", { sensitivity: "base" }),
  );
}

function blocoDisciplinas(disciplinas: string[]): string {
  if (disciplinas.length === 0) {
    return `DISCIPLINAS
Ainda não tenho disciplinas cadastradas no app. Use os nomes de disciplina do meu cronograma, escritos sempre do mesmo jeito.`;
  }
  return `DISCIPLINAS — use SOMENTE estes nomes de disciplina (escreva exatamente como estão aqui):
${disciplinas.map((d) => `- ${d}`).join("\n")}

Na coluna Disciplina da aba "Temas", use SOMENTE estes nomes de disciplina. Não invente, não traduza e não abrevie nomes.
Se um assunto do meu cronograma não se encaixar em nenhuma disciplina da lista, NÃO o tire da tabela e NÃO troque por um assunto parecido: mantenha o assunto na aba "Temas" com o nome exatamente como está no meu cronograma e avise, no fim da resposta, que é uma disciplina nova (o app vai mostrá-la em "Conteúdos novos" para eu decidir).`;
}

/** Monta o prompt completo com a lista das disciplinas reais do app. */
export function montarPromptCronograma(nomesDisciplinas: readonly unknown[] = []): string {
  const disciplinas = nomesDisciplinasParaPrompt(nomesDisciplinas);

  return `Converta meu cronograma de estudos abaixo para o formato do template Excel do Una Vox.

Responda tudo em português do Brasil. Nas colunas Atividade, Tipo e Regra de tema, use somente as palavras em português listadas abaixo — não traduza nem use outras palavras.

${blocoDisciplinas(disciplinas)}

REGRAS IMPORTANTES
- Odontologia e SUS/EBSERH são grupos, NÃO são disciplinas na aba "Temas". Na aba "Temas", nunca escreva "Odontologia", "SUS/EBSERH" ou "SUS e EBSERH" na coluna Disciplina: use a disciplina específica.
- Na aba "Rotina" é diferente: "Odontologia", "SUS" e "EBSERH" SÃO permitidos na coluna Disciplina (ali só dão nome ao bloco do horário). Nunca deixe a coluna Disciplina vazia na aba "Rotina": se o bloco é de Odontologia, escreva "Odontologia" na Disciplina (e, se quiser, o detalhe na coluna Tópico).
- As semanas começam na segunda-feira. Na aba "Temas", o "Período início" de uma semana é sempre uma segunda-feira e o "Período fim" é o domingo seguinte. Um mês começa no dia 1.
- Pausa, almoço e fechamentos (fechamento da manhã, da tarde, do dia) são blocos da aba "Rotina" e NÃO são disciplinas. Nunca coloque esses itens na aba "Temas".
- Tópico não é a disciplina: se meu cronograma só cita a matéria da semana (ex.: "Periodontia") e não traz um assunto específico, deixe a coluna Tópico EM BRANCO na aba "Temas". Nunca repita o nome da disciplina na coluna Tópico e nunca invente um assunto.
- Cada linha da aba "Temas" é UM único tópico. Se meu cronograma junta vários assuntos na mesma célula ou linha (separados por vírgula, "e", "+", "/" ou quebra de linha), crie uma linha para cada assunto, repetindo período, tipo e disciplina. Só mantenha junto quando for o nome de um único tópico (ex.: "Matrizes e determinantes"). Se ficar na dúvida, mantenha junto e liste o item numa seção "Dúvidas de separação" no fim da resposta, para eu decidir.
- Na aba "Rotina", escreva a coluna Disciplina do bloco com o MESMO nome da aba "Temas" (ex.: "Matemática", "Português"). É assim que o app mostra, em cada bloco, só o tema daquela disciplina. Exceção: "Odontologia" e "SUS" (ou "EBSERH") podem ficar como grupo na Rotina.
- Atividade "Teoria" é o bloco em que eu estudo o conteúdo (assisto aula, leio, faço resumo). Use "Questões" apenas para blocos de resolver questões (ex.: fechamento do dia). Quando eu marco um bloco de Teoria como feito, o app marca o tópico como estudado e agenda as revisões; por isso não troque Teoria por Questões em bloco de estudo de conteúdo.
- O plano começa na menor data da aba "Temas": não coloque datas anteriores ao início do plano. A aba "Rotina" vale a partir dessa data.
- Revisão e simulado vão no tema: na aba "Temas", escreva-os na coluna Tópico começando pela palavra "Revisão" ou "Simulado" (ex.: Revisão de Periodontia). Se a revisão ou o simulado for de várias disciplinas, escreva "Revisão" ou "Simulado" na coluna Disciplina. Nunca trate revisão ou simulado como disciplina nova.

O template tem 3 abas obrigatórias (Rotina, Temas, Tarefas) e 1 aba opcional (Aulas):

ABA 1 — "Rotina" (blocos semanais recorrentes):
Colunas: Dia | Início | Fim | Disciplina | Tópico (opcional) | Atividade | Cor (hex, opcional)
Exemplo: Segunda | 07:15 | 08:45 | Português | Sílaba e fonética | Teoria | #3B82F6
Exemplo de pausa (Tópico e Cor em branco): Segunda | 12:00 | 13:00 | Almoço |  | Pausa |
Dropdown Dia: Segunda, Terça, Quarta, Quinta, Sexta, Sábado, Domingo
Dropdown Atividade: Teoria, Questões, Revisão, Flashcards, Simulado, Pausa, Outro

ABA 2 — "Temas" (cronograma de temas por período):
Colunas: Período início (YYYY-MM-DD) | Período fim (YYYY-MM-DD) | Tipo | Disciplina | Tópico (opcional)
Exemplo de semana (segunda a domingo): 2026-09-21 | 2026-09-27 | semana | Português | Sílaba e fonética
Exemplo de mês (dia 1 ao último dia): 2026-09-01 | 2026-09-30 | mês | Matemática | Teoria dos conjuntos
Dropdown Tipo: semana, mês

ABA 3 — "Tarefas" (biblioteca genérica — OPCIONAL):
Colunas: Nome | Tipo | Duração (min) | Cor (hex) | Regra de tema
Exemplo: Teoria | Teoria | 90 | #3B82F6 | do período
Dropdown Tipo: Teoria, Questões, Revisão, Flashcards, Simulado, Pausa, Outro
Dropdown Regra de tema: do período, todos, nenhum

ABA 4 — "Aulas" (OPCIONAL — o que assistir/fazer em cada dia):
Colunas: Data (YYYY-MM-DD) | Disciplina | Tópico | O que assistir/fazer
Exemplo: 2026-12-16 | Português | Verbos | Tempos verbais (aulas 1 a 3)
Use só se meu cronograma diz, dia a dia, qual aula/assunto estudar. Uma linha por disciplina e por tópico no dia (se no mesmo dia há dois tópicos da mesma disciplina, faça duas linhas). A Disciplina e o Tópico devem ser escritos igual à aba "Temas". Use só datas em que a disciplina tem bloco na aba "Rotina". Se o dia traz dois tópicos, escreva a descrição de cada um na sua própria linha (não junte com "+"). Quando o cronograma não detalha o dia, não invente aulas: deixe a aba "Aulas" de fora.

Regras de formato:
- Se meu cronograma tem horários fixos todos os dias, coloque na aba "Rotina".
- Se tem temas por semana/mês, coloque na aba "Temas".
- Se tem atividades genéricas (ex: "Teoria 90min"), coloque na aba "Tarefas".
- Use o formato de data YYYY-MM-DD.
- Use o formato de horário HH:MM (24h).
- Se não souber a cor, use #3B82F6 (azul).

Meu cronograma:
[COLE AQUI SEU CRONOGRAMA — pode ser texto, PDF copiado, Excel, Notion, etc.]

Retorne APENAS o conteúdo das abas em formato de tabela Markdown, pronto para eu copiar e colar no Excel, em português.`;
}

/** Prompt sem a lista de disciplinas (usado quando não dá para ler as disciplinas do app). */
export const CRONOGRAMA_IMPORT_PROMPT = montarPromptCronograma([]);
