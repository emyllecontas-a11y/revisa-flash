// api/_lib/ia/erros.ts

import type { CodigoErroIa, ErroIa, ProvedorIa } from "./tipos.js";

export function classificarErroHttp(
  status: number,
  corpoTexto?: string,
  provedor?: ProvedorIa,
  modelo?: string,
): ErroIa {
  let codigo: CodigoErroIa = "temporario";
  let mensagem = "Erro temporário na IA.";

  if (status === 401 || status === 403) {
    codigo = "autenticacao";
    mensagem = "Erro de autenticação com o provedor de IA.";
  } else if (status === 402) {
    codigo = "pagamento";
    mensagem = "Erro de pagamento ou saldo esgotado.";
  } else if (status === 404) {
    codigo = "modelo_indisponivel";
    mensagem = "Modelo de IA não encontrado ou indisponível.";
  } else if (status === 413) {
    codigo = "grande_demais";
    mensagem = "O pedido é grande demais para o modelo.";
  } else if (status === 429) {
    if (corpoTexto && (corpoTexto.includes("3036") || corpoTexto.toLowerCase().includes("daily") || corpoTexto.toLowerCase().includes("quota"))) {
      codigo = "cota_diaria";
      mensagem = "Cota diária de IA esgotada.";
    } else {
      codigo = "limite_curto";
      mensagem = "Limite de requisições por minuto excedido.";
    }
  } else if (status === 503 || status === 504) {
    codigo = "capacidade";
    mensagem = "Serviço de IA temporariamente sem capacidade.";
  } else if (corpoTexto && corpoTexto.toLowerCase().includes("blocked")) {
    codigo = "conteudo_bloqueado";
    mensagem = "Conteúdo bloqueado pelas políticas de segurança.";
  }

  return {
    codigo,
    mensagem,
    provedor,
    modelo,
    statusHttp: status,
    detalhes: corpoTexto,
  };
}

export function criarErroTimeout(provedor?: ProvedorIa, modelo?: string): ErroIa {
  return {
    codigo: "timeout",
    mensagem: "A requisição de IA excedeu o tempo limite.",
    provedor,
    modelo,
  };
}

export function criarErroSaidaInvalida(provedor?: ProvedorIa, modelo?: string): ErroIa {
  return {
    codigo: "saida_invalida",
    mensagem: "A resposta da IA veio vazia ou em formato inválido.",
    provedor,
    modelo,
  };
}
