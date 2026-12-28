// api/entender.ts
//
// Quando o assistente não reconhece uma frase, o Gemma 4 26B (Cloudflare Workers AI, plano
// gratuito) escolhe uma ação de uma lista fechada. Só a frase é enviada. Nada é registrado em log.
//
// Variáveis de ambiente: as mesmas de api/perguntar.ts.
// A verificação de login é a mesma de api/pontuar.ts.

import type { VercelRequest, VercelResponse } from "@vercel/node";
import { extrairUsuarioReq } from "./_lib/auth.js";
import { excedeuLimite } from "./_lib/limiteUsuario.js";
import { executarIa } from "./_lib/ia/executar.js";

const MODELO = "@cf/google/gemma-4-26b-a4b-it";
const LIMITE_POR_MINUTO = 8;
const LIMITE_FRASE = 300;

export const config = { maxDuration: 30 };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") return res.status(405).json({ erro: "metodo" });

  if (!process.env.CLERK_SECRET_KEY) {
    return res.status(503).json({ erro: "nao-configurado" });
  }

  const usuario = await extrairUsuarioReq(req);
  if (!usuario) return res.status(401).json({ erro: "login" });
  if (excedeuLimite(usuario, LIMITE_POR_MINUTO)) return res.status(429).json({ erro: "muitas" });

  const { frase } = (req.body ?? {}) as { frase?: unknown };
  if (typeof frase !== "string" || !frase.trim() || frase.length > LIMITE_FRASE) {
    return res.status(400).json({ erro: "pedido" });
  }

  const resultado = await executarIa("entender", frase.trim(), "cloudflare", MODELO);

  if (resultado.sucesso) {
    return res.status(200).json({ texto: resultado.texto });
  }

  const codigo = resultado.erro.codigo;
  if (codigo === "cota_diaria" || codigo === "limite_curto") {
    return res.status(429).json({ erro: "limite-diario" });
  }
  if (codigo === "autenticacao" || codigo === "pagamento") {
    return res.status(502).json({ erro: "credencial" });
  }
  return res.status(502).json({ erro: "ia" });
}
