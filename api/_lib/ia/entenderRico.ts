// Pedido e resposta da tarefa entender_rico. Funções puras: nada é registrado.

export const INTENCOES = [
  "duvida", "pesquisar_depois", "anexar_a_nota",
  "motivo_erro", "criar_nota_conceito", "abrir_nota_existente",
  "ligar_notas", "sem_acao",
] as const;

const CAMPOS: Record<string, Record<string, number>> = {
  aula: { disciplina: 80, topico: 80, subtopico: 80, titulo_aula: 80, trecho_atual: 400 },
  questao: { disciplina: 80, topico: 80, texto_questao_resumido: 300, alternativa_escolhida: 10 },
  revisao: { deck: 80, frente_card: 200 },
  nota: {},
  erro: { questao_resumida: 300 },
  geral: { ultima_disciplina: 80, ultimo_topico: 80 },
};

/** Só passam os campos conhecidos. Ids e hashes não vão para a IA. */
export function montarPedidoRico(frase: unknown, contexto: unknown) {
  if (typeof frase !== "string" || !frase.trim() || frase.length > 400) return null;
  const origem = (contexto && typeof contexto === "object" ? contexto : {}) as Record<string, unknown>;
  const tipo = typeof origem.tipo === "string" && Object.prototype.hasOwnProperty.call(CAMPOS, origem.tipo) ? origem.tipo : "geral";
  const limpo: Record<string, string> = { tipo };
  let sobra = 700;
  for (const [campo, max] of Object.entries(CAMPOS[tipo]!)) {
    const valor = origem[campo];
    if (typeof valor !== "string" || !valor) continue;
    const cortado = valor.slice(0, Math.min(max, sobra));
    sobra -= cortado.length;
    if (cortado) limpo[campo] = cortado;
  }
  return { frase: frase.trim(), contexto: limpo, mensagem: JSON.stringify({ frase: frase.trim(), contexto: limpo }) };
}

const simples = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Intenção fora da lista vira sem_acao. Conceito que não foi dito nem está na tela é descartado. */
export function lerRico(texto: string, visto: string) {
  try {
    const bruto = JSON.parse(texto.match(/\{[\s\S]*\}/)?.[0] ?? "") as Record<string, unknown>;
    const intencao = INTENCOES.find((i) => i === bruto.intencao) ?? "sem_acao";
    const conceito = typeof bruto.conceito === "string" ? bruto.conceito.trim().slice(0, 80) : "";
    const justificativa = typeof bruto.justificativa === "string" ? bruto.justificativa.slice(0, 120) : "";
    return {
      intencao,
      conceito: conceito && simples(visto).includes(simples(conceito)) ? conceito : null,
      justificativa: justificativa || null,
    };
  } catch {
    return null;
  }
}
