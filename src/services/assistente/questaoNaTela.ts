// Qual questão já respondida está na tela, para o "errei ..." do assistente. Só memória, sem rede.
import { useEffect } from 'react';

interface QuestaoBruta {
  id: string;
  enunciado: string;
  alternativas?: { letra: string; texto: string; correta: boolean }[] | null;
  gabarito_letra?: string | null;
  gabarito_ce?: boolean | null;
  area?: string | null;
  disciplina?: string | null;
  assunto?: string | null;
  subassunto?: string | null;
}

export interface QuestaoNaTela {
  id: string;
  enunciado: string;
  respostaCerta: string;
  suaResposta: string;
  assuntos: string[];
}

const limpar = (t: string) => t.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

export function dadosDaQuestao(q: QuestaoBruta, resposta?: string | null): QuestaoNaTela {
  const porExtenso = (letra?: string | null) => {
    if (!letra) return '';
    const alternativa = q.alternativas?.find((a) => a.letra === letra);
    if (alternativa) return `${letra}) ${limpar(alternativa.texto)}`;
    return letra === 'C' ? 'Certo' : letra === 'E' ? 'Errado' : letra;
  };
  const certa =
    q.alternativas?.find((a) => a.correta)?.letra ??
    q.gabarito_letra ??
    (q.gabarito_ce === true ? 'C' : q.gabarito_ce === false ? 'E' : null);
  return {
    id: q.id,
    enunciado: limpar(q.enunciado),
    respostaCerta: porExtenso(certa),
    suaResposta: porExtenso(resposta),
    assuntos: [q.disciplina ?? q.area, q.assunto, q.subassunto].filter((a): a is string => !!a),
  };
}

export function textoDoErro(motivo: string, q: QuestaoNaTela): string {
  return [
    motivo.trim(),
    q.assuntos.length ? `Assunto: ${q.assuntos.join(' · ')}` : '',
    `Questão: ${q.enunciado.length > 400 ? `${q.enunciado.slice(0, 400)}...` : q.enunciado}`,
    q.suaResposta && `Marquei: ${q.suaResposta}`,
    q.respostaCerta && `Resposta certa: ${q.respostaCerta}`,
  ].filter(Boolean).join('\n');
}

const abertas: QuestaoNaTela[] = [];
export const questaoNaTela = (): QuestaoNaTela | undefined => abertas[abertas.length - 1];

export function registrarQuestao(q: QuestaoNaTela): () => void {
  abertas.push(q);
  return () => {
    const i = abertas.indexOf(q);
    if (i >= 0) abertas.splice(i, 1);
  };
}

/** `questao` só deve vir preenchida depois que a correção já apareceu. */
export function useQuestaoNaTela(questao: QuestaoBruta | null | undefined, resposta?: string | null) {
  const chave = questao ? JSON.stringify(dadosDaQuestao(questao, resposta)) : '';
  useEffect(() => (chave ? registrarQuestao(JSON.parse(chave)) : undefined), [chave]);
}
