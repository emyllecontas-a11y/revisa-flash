// src/utils/questaoParecida.ts
//
// Reconhece a MESMA questão vinda de fontes diferentes (ex.: TEC e Gran), em que
// o hash exato não bate porque a formatação, a banca ou o texto de apoio mudam.
// Compara o texto das alternativas e o final do enunciado (o comando da questão),
// ignorando HTML, acentos, pontuação, espaços e imagens.

export interface QuestaoComparavel {
  ano: number | null;
  tipo_questao: string;
  enunciado: string;
  alternativas: { texto: string }[] | null;
}

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " " };

export function soTexto(html: string | null | undefined): string {
  return (html || "")
    .replace(/\[IMAGEM:\s*.+?\]/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(amp|lt|gt|quot|nbsp);/g, (_, e: string) => ENTIDADES[e])
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function mesmoFinal(a: string, b: string, tamanho: number): boolean {
  const n = Math.min(tamanho, a.length, b.length);
  // Enunciado curto demais para decidir: só vale se for idêntico.
  if (n < 30) return a === b;
  return a.slice(-n) === b.slice(-n);
}

export function mesmaQuestao(a: QuestaoComparavel, b: QuestaoComparavel): boolean {
  if (a.tipo_questao !== b.tipo_questao) return false;
  if (a.ano && b.ano && a.ano !== b.ano) return false;

  const alternativas = (q: QuestaoComparavel) =>
    (q.alternativas ?? []).map((x) => soTexto(x.texto)).sort().join("|");
  const altA = alternativas(a);
  if (altA !== alternativas(b)) return false;

  // Sem alternativas (certo/errado) o enunciado precisa coincidir em um trecho maior.
  return mesmoFinal(soTexto(a.enunciado), soTexto(b.enunciado), altA ? 80 : 200);
}
