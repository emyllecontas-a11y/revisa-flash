// api/_lib/ia/provedores/openrouter.ts

import type { AdaptadorIa, ConfigFuncionalidade, ResultadoIa } from "../tipos.js";
import { classificarErroHttp, criarErroTimeout, criarErroSaidaInvalida } from "../erros.js";

export const adaptadorOpenrouter: AdaptadorIa = {
  provedor: "openrouter",
  async executar(
    modelo: string,
    promptOrMessages: string | Array<{ role: string; content: string }>,
    config: ConfigFuncionalidade,
  ): Promise<ResultadoIa> {
    const chave = process.env.OPENROUTER_API_KEY?.trim();

    const messages = typeof promptOrMessages === "string"
      ? [
          ...(config.sistema ? [{ role: "system", content: config.sistema }] : []),
          { role: "user", content: promptOrMessages },
        ]
      : [
          ...(config.sistema ? [{ role: "system", content: config.sistema }] : []),
          ...promptOrMessages,
        ];

    try {
      const resposta = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(chave ? { Authorization: `Bearer ${chave}` } : {}),
          "HTTP-Referer": "https://revisa-flash.vercel.app",
          "X-Title": "Revisa Flash",
        },
        body: JSON.stringify({
          model: modelo,
          messages,
          temperature: config.temperatura,
          max_tokens: config.maxOutputTokens,
          provider: {
            data_collection: "deny",
          },
        }),
        signal: AbortSignal.timeout(config.prazoMs),
      });

      const textoCorpo = await resposta.text();
      let corpo: any = {};
      try {
        corpo = JSON.parse(textoCorpo);
      } catch {}

      if (!resposta.ok) {
        const xRateLimitReset = resposta.headers.get("x-ratelimit-reset");
        const xShouldRetry = resposta.headers.get("x-should-retry");
        const providerCode = corpo.error?.metadata?.provider_code;
        const limitSource = corpo.error?.metadata?.limit_source;

        let erroObj = classificarErroHttp(resposta.status, textoCorpo, "openrouter", modelo);
        if (resposta.status === 402) {
          erroObj.codigo = "pagamento";
          erroObj.mensagem = "Erro de pagamento ou saldo esgotado no OpenRouter.";
        }
        if (resposta.status === 403 && limitSource) {
          erroObj.detalhes = { ...(typeof erroObj.detalhes === "object" && erroObj.detalhes ? erroObj.detalhes : {}), limitSource };
        }
        if (xRateLimitReset || xShouldRetry || providerCode) {
          erroObj.detalhes = {
            ...(typeof erroObj.detalhes === "object" && erroObj.detalhes ? erroObj.detalhes : {}),
            xRateLimitReset,
            xShouldRetry,
            providerCode,
          };
        }

        return { sucesso: false, erro: erroObj };
      }

      const saida = corpo.choices?.[0]?.message?.content;
      const textoFinal = typeof saida === "string" ? saida.trim() : "";

      if (!textoFinal) {
        return { sucesso: false, erro: criarErroSaidaInvalida("openrouter", modelo) };
      }

      return {
        sucesso: true,
        texto: textoFinal,
        provedor: "openrouter",
        modelo,
        uso: corpo.usage ? {
          promptTokens: corpo.usage.prompt_tokens,
          completionTokens: corpo.usage.completion_tokens,
        } : undefined,
      };
    } catch (err: any) {
      if (err?.name === "AbortError") {
        return { sucesso: false, erro: criarErroTimeout("openrouter", modelo) };
      }
      return {
        sucesso: false,
        erro: {
          codigo: "temporario",
          mensagem: err?.message || "Erro de rede ao chamar OpenRouter.",
          provedor: "openrouter",
          modelo,
        },
      };
    }
  },
};
