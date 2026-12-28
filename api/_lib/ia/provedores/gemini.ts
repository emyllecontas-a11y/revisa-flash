// api/_lib/ia/provedores/gemini.ts

import type { AdaptadorIa, ConfigFuncionalidade, ResultadoIa } from "../tipos.js";
import { classificarErroHttp, criarErroTimeout, criarErroSaidaInvalida } from "../erros.js";

export const adaptadorGemini: AdaptadorIa = {
  provedor: "gemini",
  async executar(
    modelo: string,
    promptOrMessages: string | Array<{ role: string; content: string }>,
    config: ConfigFuncionalidade,
  ): Promise<ResultadoIa> {
    const chave = process.env.GEMINI_API_KEY?.trim();

    if (!chave) {
      return {
        sucesso: false,
        erro: {
          codigo: "autenticacao",
          mensagem: "Chave do Gemini não configurada.",
          provedor: "gemini",
          modelo,
        },
      };
    }

    let contents: any[] = [];
    if (typeof promptOrMessages === "string") {
      contents = [{ role: "user", parts: [{ text: promptOrMessages }] }];
    } else {
      contents = promptOrMessages.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));
    }

    const payload: any = {
      contents,
      generationConfig: {
        temperature: config.temperatura,
        maxOutputTokens: config.maxOutputTokens,
      },
    };

    if (config.sistema) {
      payload.systemInstruction = { parts: [{ text: config.sistema }] };
    }

    try {
      const resposta = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": chave,
          },
          body: JSON.stringify(payload),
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
          erro: classificarErroHttp(resposta.status, textoCorpo, "gemini", modelo),
        };
      }

      const candidato = corpo.candidates?.[0];
      const saida = (candidato?.content?.parts ?? [])
        .map((p: any) => p.text ?? "")
        .join("")
        .trim();

      if (!saida) {
        return {
          sucesso: false,
          erro: criarErroSaidaInvalida("gemini", modelo),
        };
      }

      return {
        sucesso: true,
        texto: saida,
        provedor: "gemini",
        modelo,
        uso: {
          promptTokens: corpo.usageMetadata?.promptTokenCount,
          completionTokens: corpo.usageMetadata?.candidatesTokenCount,
        },
      };
    } catch (err: any) {
      if (err?.name === "AbortError") {
        return {
          sucesso: false,
          erro: criarErroTimeout("gemini", modelo),
        };
      }
      return {
        sucesso: false,
        erro: {
          codigo: "temporario",
          mensagem: err?.message || "Erro de rede ao chamar Gemini.",
          provedor: "gemini",
          modelo,
        },
      };
    }
  },
};
