// api/_lib/ia/provedores/cloudflare.ts

import type { AdaptadorIa, ConfigFuncionalidade, ResultadoIa } from "../tipos.js";
import { classificarErroHttp, criarErroTimeout, criarErroSaidaInvalida } from "../erros.js";

export const adaptadorCloudflare: AdaptadorIa = {
  provedor: "cloudflare",
  async executar(
    modelo: string,
    promptOrMessages: string | Array<{ role: string; content: string }>,
    config: ConfigFuncionalidade,
  ): Promise<ResultadoIa> {
    const conta = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
    const chave = process.env.CLOUDFLARE_API_TOKEN?.trim();

    if (!conta || !chave) {
      return {
        sucesso: false,
        erro: {
          codigo: "autenticacao",
          mensagem: "Credenciais da Cloudflare não configuradas.",
          provedor: "cloudflare",
          modelo,
        },
      };
    }

    const messages = typeof promptOrMessages === "string"
      ? [
          { role: "system", content: config.sistema },
          { role: "user", content: promptOrMessages },
        ]
      : promptOrMessages;

    try {
      const resposta = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(conta)}/ai/run/${modelo}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${chave}`,
          },
          body: JSON.stringify({
            messages,
            temperature: config.temperatura,
            max_completion_tokens: config.maxOutputTokens,
            chat_template_kwargs: { enable_thinking: false },
          }),
          signal: AbortSignal.timeout(config.prazoMs),
        },
      );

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
          erro: classificarErroHttp(resposta.status, textoCorpo, "cloudflare", modelo),
        };
      }

      if (corpo.errors?.some((e: any) => e.code === 3036)) {
        return {
          sucesso: false,
          erro: {
            codigo: "cota_diaria",
            mensagem: "Cota diária da Cloudflare esgotada.",
            provedor: "cloudflare",
            modelo,
            statusHttp: 429,
          },
        };
      }

      const saida = corpo.result?.choices?.[0]?.message?.content ?? corpo.result?.response;
      const textoFinal = typeof saida === "string" ? saida.trim() : "";

      if (!textoFinal) {
        return {
          sucesso: false,
          erro: criarErroSaidaInvalida("cloudflare", modelo),
        };
      }

      return {
        sucesso: true,
        texto: textoFinal,
        provedor: "cloudflare",
        modelo,
        uso: corpo.result?.usage,
      };
    } catch (err: any) {
      if (err?.name === "AbortError") {
        return {
          sucesso: false,
          erro: criarErroTimeout("cloudflare", modelo),
        };
      }
      return {
        sucesso: false,
        erro: {
          codigo: "temporario",
          mensagem: err?.message || "Erro de rede ao chamar Cloudflare.",
          provedor: "cloudflare",
          modelo,
        },
      };
    }
  },
};
