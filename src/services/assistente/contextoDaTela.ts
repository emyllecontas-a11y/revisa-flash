// Monta o `contexto` da tela para o assistente (plano 03, seção 4).
// Função pura: não lê o banco, não usa a rede e não grava nada.
// Só os campos listados aqui saem; texto longo é sempre cortado.

export interface EstadoDaTela {
  disciplina?: string | null;
  topico?: string | null;
  subtopico?: string | null;
  aula?: { titulo?: string | null; trecho?: string | null } | null;
  questao?: { texto?: string | null; alternativaEscolhida?: string | null } | null;
  card?: { deck?: string | null; frente?: string | null } | null;
  nota?: { id?: string | null; hashTexto?: string | null; conceitos?: string[] } | null;
  erro?: { id?: string | null; questao?: string | null } | null;
}

export type ContextoDaTela =
  | { tipo: 'aula'; disciplina: string; topico: string; subtopico: string; titulo_aula: string; trecho_atual: string }
  | { tipo: 'questao'; disciplina: string; topico: string; texto_questao_resumido: string; alternativa_escolhida: string }
  | { tipo: 'revisao'; deck: string; frente_card: string }
  | { tipo: 'nota'; nota_id: string; hash_texto: string; conceitos_ja_identificados: string[] }
  | { tipo: 'erro'; erro_id: string; questao_resumida: string }
  | { tipo: 'geral'; ultima_disciplina: string; ultimo_topico: string };

export const LIMITE_TOTAL = 800;
const NOME = 80;

/** Junta espaços e corta sem partir um emoji ao meio. */
const cortar = (texto: string | null | undefined, max = NOME) =>
  Array.from((texto ?? '').replace(/\s+/g, ' ').trim()).slice(0, max).join('');

function montar(pathname: string, e: EstadoDaTela): ContextoDaTela {
  const partes = pathname.split('/').filter(Boolean);
  const [raiz, segunda, terceira] = partes;
  const disciplina = cortar(e.disciplina);
  const topico = cortar(e.topico);

  if (raiz === 'cerebro') {
    // Ficha aberta pela rota, ou bloco ativo no diário
    const id = segunda === 'nota' ? terceira : !segunda ? e.nota?.id : undefined;
    if (id) {
      const mesma = !e.nota?.id || e.nota.id === id;
      return {
        tipo: 'nota',
        nota_id: cortar(id),
        hash_texto: mesma ? cortar(e.nota?.hashTexto) : '',
        conceitos_ja_identificados: mesma ? (e.nota?.conceitos ?? []).slice(0, 5).map((c) => cortar(c, 60)) : [],
      };
    }
  }
  // /aulas/:disciplina/:aula (as telas de tópico têm "topico" no meio)
  if (raiz === 'aulas' && partes.length === 3 && terceira !== 'topico' && e.aula) {
    return {
      tipo: 'aula', disciplina, topico, subtopico: cortar(e.subtopico),
      titulo_aula: cortar(e.aula.titulo), trecho_atual: cortar(e.aula.trecho, 400),
    };
  }
  if ((raiz === 'simulados' || raiz === 'listas') && segunda && e.questao) {
    return {
      tipo: 'questao', disciplina, topico,
      texto_questao_resumido: cortar(e.questao.texto, 300),
      alternativa_escolhida: cortar(e.questao.alternativaEscolhida, 10),
    };
  }
  // Só há revisão quando um card está na tela
  if (raiz === 'flashcards' && e.card) {
    return { tipo: 'revisao', deck: cortar(e.card.deck), frente_card: cortar(e.card.frente, 200) };
  }
  if (raiz === 'erros' && e.erro?.id) {
    return { tipo: 'erro', erro_id: cortar(e.erro.id), questao_resumida: cortar(e.erro.questao, 300) };
  }
  return { tipo: 'geral', ultima_disciplina: disciplina, ultimo_topico: topico };
}

export function montarContextoDaTela(pathname: string, estado: EstadoDaTela = {}): ContextoDaTela {
  const contexto = montar(pathname, estado);
  // Se passar do total, encurta o texto mais longo da tela
  const sobra = JSON.stringify(contexto).length - LIMITE_TOTAL;
  if (sobra > 0 && contexto.tipo === 'aula') {
    contexto.trecho_atual = contexto.trecho_atual.slice(0, Math.max(0, contexto.trecho_atual.length - sobra));
  }
  return contexto;
}
