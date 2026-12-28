// api/_lib/ia/provedores/openaiCompativel.ts

import type { AdaptadorIa, ConfigFuncionalidade, ResultadoIa, ProvedorIa } from "../tipos.js";
import { classificarErroHttp, criarErroTimeout, criarErroSaidaInvalida } from "../erros.js";

export interface OpcoesOpenaiCompativel {
  provedor: ProvedorIa;
  urlBase: string;
  obterChave: () => string | undefined;
  extrasPayload?: Record<string, any>;
  cabecalhosExtras?: Record<string, string>;
}

export function criarAdaptadorOpenaiCompativel(opcoes: OpcoesOpenaiCompativel): AdaptadorIa {
  return {
    provedor: opcoes.provedor,
    async executar(
      modelo: string,
      promptOrMessages: string | Array<{ role: string; content: string }>,
      config: ConfigFuncionalidade,
    ): Promise<ResultadoIa> {
      const chave = opcoes.obterChave()?.trim();

      if (!chave && opcoes.provedor !== "openrouter") {
        return {
          sucesso: false,
          erro: {
            codigo: "autenticacao",
            mensagem: `Chave do provedor ${opcoes.provedor} não configurada.`,
            provedor: opcoes.provedor,
            modelo,
          },
        };
      }

      let messages: Array<{ role: string; content: string }> = [];
      if (typeof promptOrMessages === "string") {
        messages = [
          ...(config.sistema ? [{ role: "system", content: config.sistema }] : []),
          { role: "user", content: promptOrMessages },
        ];
      } else {
        messages = [
          ...(config.sistema ? [{ role: "system", content: config.sistema }] : []),
          ...promptOrMessages,
        ];
      }

      const payload: any = {
        model: modelo,
        messages,
        temperature: config.temperatura,
        max_tokens: config.maxOutputTokens,
        ...(opcoes.extrasPayload ?? {}),
      };

      const cabecalhos: Record<string, string> = {
        "Content-Type": "application/json",
        ...(chave ? { Authorization: `Bearer ${chave}` } : {}),
        ...(opcoes.cabecalhosExtras ?? {}),
      };

      try {
        const resposta = await fetch(opcoes.urlBase, {
          method: "POST",
          headers: cabecalhos,
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(config.prazoMs),
        });

        const textoCorpo = await resposta.text();
        let corpo: any = {};
        try {
          corpo = JSON.parse(textoCorpo);
        } catch {
          // ignora erro de parse
        }

        if (!resposta.ok) {
          return {
            sucesso: false,
            erro: classificarErroHttp(resposta.status, textoCorpo, opcoes.provedor, modelo),
          };
        }

        const saida = corpo.choices?.[0]?.message?.content;
        const textoFinal = typeof saida === "string" ? saida.trim() : "";

        if (!textoFinal) {
          return {
            sucesso: false,
            erro: criarErroSaidaInvalida(opcoes.provedor, modelo),
          };
        }

        return {
          sucesso: true,
          texto: textoFinal,
          provedor: opcoes.provedor,
          modelo,
          uso: corpo.usage ? {
            promptTokens: corpo.usage.prompt_tokens,
            completionTokens: corpo.usage.completion_tokens,
          } : undefined,
        };
      } catch (err: any) {
        if (err?.name === "AbortError") {
          return {
            sucesso: false,
            erro: criarErroTimeout(opcoes.provedor, modelo),
          };
        }
        return {
          sucesso: false,
          erro: {
            codigo: "temporario",
            mensagem: err?.message || `Erro de rede ao chamar ${opcoes.provedor}.`,
            provedor: opcoes.provedor,
            modelo,
          },
        };
      }
    },
  };
}
