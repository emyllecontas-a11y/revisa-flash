import type { VercelRequest, VercelResponse } from "@vercel/node";
import { extrairUsuarioReq } from "./_lib/auth.js";
import { excedeuLimite } from "./_lib/limiteUsuario.js";
import { executarIa } from "./_lib/ia/executar.js";

const MODELO = "@cf/google/gemma-4-26b-a4b-it";
const LIMITE_POR_MINUTO = 5;

export const config = { maxDuration: 30 };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") return res.status(405).json({ erro: "metodo" });

  if (!process.env.CLERK_SECRET_KEY) {
    return res.status(503).json({ erro: "nao-configurado" });
  }

  const usuario = await extrairUsuarioReq(req);
  if (!usuario) return res.status(401).json({ erro: "login" });
  if (excedeuLimite(usuario, LIMITE_POR_MINUTO)) return res.status(429).json({ erro: "muitas" });

  const { tarefa, nota } = (req.body ?? {}) as { tarefa?: string, nota?: { texto: string } };
  if (tarefa !== "conceitos" && tarefa !== "relacoes") {
    return res.status(400).json({ erro: "pedido" });
  }
  if (!nota?.texto || nota.texto.length > 5000) {
    return res.status(400).json({ erro: "pedido" });
  }

  const resultado = await executarIa(tarefa, nota.texto, "cloudflare", MODELO);

  if (resultado.sucesso) {
    return res.status(200).json({ resultado: resultado.texto });
  }

  const codigo = resultado.erro.codigo;
  if (codigo === "cota_diaria" || codigo === "limite_curto") {
    return res.status(429).json({ erro: "limite-diario" });
  }
  return res.status(502).json({ erro: "ia" });
}
