// api/pontuar.ts
//
// Pontua um texto ditado (vírgulas, pontos, maiúsculas, parágrafos) usando a IA do Google
// (Gemini, plano gratuito). A IA só recebe o texto e devolve o MESMO texto pontuado;
// o app ainda confere no navegador que nenhuma palavra foi trocada.
//
// Variáveis de ambiente (Vercel > Settings > Environment Variables):
//   GEMINI_API_KEY   (obrigatória) chave gratuita de https://aistudio.google.com/apikey
//   CLERK_SECRET_KEY (já existe, usada pelo webhook) valida quem está logado
//   GEMINI_MODEL     (opcional) para trocar o modelo, ex.: gemini-2.5-flash-lite
//
// Sem nenhuma dependência nova: o login é verificado com o módulo crypto do Node.

import type { VercelRequest, VercelResponse } from "@vercel/node";
import { extrairUsuarioReq } from "./_lib/auth.js";
import { excedeuLimite } from "./_lib/limiteUsuario.js";
import { executarIa } from "./_lib/ia/executar.js";

const LIMITE_CARACTERES = 4000;
const LIMITE_POR_MINUTO = 30;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") return res.status(405).json({ erro: "metodo" });

  if (!process.env.CLERK_SECRET_KEY) {
    return res.status(503).json({ erro: "nao-configurado" });
  }

  const usuario = await extrairUsuarioReq(req);
  if (!usuario) return res.status(401).json({ erro: "login" });

  // Trava geral das IAs. Só o valor "desligado" bloqueia.
  if (process.env.IA_GATEWAY?.trim() === "desligado") return res.status(503).json({ erro: "nao-configurado" });
  if (excedeuLimite(usuario, LIMITE_POR_MINUTO)) return res.status(429).json({ erro: "limite" });

  const texto = typeof req.body?.texto === "string" ? req.body.texto.trim() : "";
  if (!texto) return res.status(400).json({ erro: "vazio" });
  if (texto.length > LIMITE_CARACTERES) return res.status(413).json({ erro: "grande" });

  const resultado = await executarIa("pontuar", texto, "gemini", process.env.GEMINI_MODEL);

  if (resultado.sucesso) {
    return res.status(200).json({ texto: resultado.texto });
  }

  const codigo = resultado.erro.codigo;
  if (codigo === "limite_curto" || codigo === "cota_diaria") {
    return res.status(429).json({ erro: "limite" });
  }
  if (codigo === "autenticacao" || codigo === "pagamento") {
    return res.status(503).json({ erro: "nao-configurado" });
  }
  return res.status(502).json({ erro: "ia" });
}
