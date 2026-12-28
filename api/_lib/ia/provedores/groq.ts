// api/_lib/ia/provedores/groq.ts

import type { AdaptadorIa, ConfigFuncionalidade, ResultadoIa } from "../tipos.js";
import { criarAdaptadorOpenaiCompativel } from "./openaiCompativel.js";
import { classificarErroHttp, criarErroTimeout, criarErroSaidaInvalida } from "../erros.js";

const baseGroq = criarAdaptadorOpenaiCompativel({
  provedor: "groq",
  urlBase: "https://api.groq.com/openai/v1/chat/completions",
  obterChave: () => process.env.GROQ_API_KEY,
});

export const adaptadorGroq: AdaptadorIa = {
  provedor: "groq",
  async executar(
    modelo: string,
    promptOrMessages: string | Array<{ role: string; content: string }>,
    config: ConfigFuncionalidade,
  ): Promise<ResultadoIa> {
    const chave = process.env.GROQ_API_KEY?.trim();
    if (!chave) {
      return {
        sucesso: false,
        erro: {
          codigo: "autenticacao",
          mensagem: "Chave do Groq não configurada.",
          provedor: "groq",
          modelo,
        },
      };
    }

    try {
      const resposta = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${chave}`,
        },
        body: JSON.stringify({
          model: modelo,
          messages: typeof promptOrMessages === "string"
            ? [
                ...(config.sistema ? [{ role: "system", content: config.sistema }] : []),
                { role: "user", content: promptOrMessages },
              ]
            : [
                ...(config.sistema ? [{ role: "system", content: config.sistema }] : []),
                ...promptOrMessages,
              ],
          temperature: config.temperatura,
          max_tokens: config.maxOutputTokens,
        }),
        signal: AbortSignal.timeout(config.prazoMs),
      });

      const textoCorpo = await resposta.text();
      let corpo: any = {};
      try {
        corpo = JSON.parse(textoCorpo);
      } catch {}

      if (!resposta.ok) {
        const retryAfter = resposta.headers.get("retry-after");
        const xLimitRemaining = resposta.headers.get("x-ratelimit-remaining-requests");
        const erroObj = classificarErroHttp(resposta.status, textoCorpo, "groq", modelo);
        if (retryAfter) {
          erroObj.detalhes = { ...(typeof erroObj.detalhes === "object" && erroObj.detalhes ? erroObj.detalhes : {}), retryAfter, xLimitRemaining };
        }
        return { sucesso: false, erro: erroObj };
      }

      const saida = corpo.choices?.[0]?.message?.content;
      const textoFinal = typeof saida === "string" ? saida.trim() : "";

      if (!textoFinal) {
        return { sucesso: false, erro: criarErroSaidaInvalida("groq", modelo) };
      }

      return {
        sucesso: true,
        texto: textoFinal,
        provedor: "groq",
        modelo,
        uso: corpo.usage ? {
          promptTokens: corpo.usage.prompt_tokens,
          completionTokens: corpo.usage.completion_tokens,
        } : undefined,
      };
    } catch (err: any) {
      if (err?.name === "AbortError") {
        return { sucesso: false, erro: criarErroTimeout("groq", modelo) };
      }
      return {
        sucesso: false,
        erro: {
          codigo: "temporario",
          mensagem: err?.message || "Erro de rede ao chamar Groq.",
          provedor: "groq",
          modelo,
        },
      };
    }
  },
};
