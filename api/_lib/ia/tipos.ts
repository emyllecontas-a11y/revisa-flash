// api/_lib/ia/tipos.ts

export type ProvedorIa = "cloudflare" | "gemini" | "openrouter" | "groq";

export type FuncionalidadeIa = "entender" | "perguntar" | "pontuar" | "conceitos" | "relacoes" | "complementos" | "entender_rico" | "sugerir_cards" | "caderno" | "cards_grifos";

export type CodigoErroIa =
  | "limite_curto"
  | "cota_diaria"
  | "capacidade"
  | "temporario"
  | "timeout"
  | "autenticacao"
  | "pagamento"
  | "modelo_indisponivel"
  | "grande_demais"
  | "pedido_invalido"
  | "conteudo_bloqueado"
  | "saida_invalida";

export interface ErroIa {
  codigo: CodigoErroIa;
  mensagem: string;
  provedor?: ProvedorIa;
  modelo?: string;
  statusHttp?: number;
  detalhes?: unknown;
}

export type ResultadoIa =
  | { sucesso: true; texto: string; provedor: ProvedorIa; modelo: string; uso?: { promptTokens?: number; completionTokens?: number } }
  | { sucesso: false; erro: ErroIa };

export interface ConfigFuncionalidade {
  temperatura: number;
  maxOutputTokens: number;
  prazoMs: number;
  sistema: string;
  validador?: (texto: string) => boolean;
}

export interface AdaptadorIa {
  provedor: ProvedorIa;
  executar(modelo: string, promptOrMessages: string | Array<{ role: string; content: string }>, config: ConfigFuncionalidade): Promise<ResultadoIa>;
}
