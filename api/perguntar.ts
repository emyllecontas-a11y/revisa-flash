// api/perguntar.ts
//
// Responde perguntas sobre as anotações de um assunto com o Gemma 4 26B (modelo aberto)
// na Cloudflare Workers AI, plano gratuito. Nada do que é enviado é registrado em log.
//
// Variáveis de ambiente (Vercel > Settings > Environment Variables):
//   CLOUDFLARE_ACCOUNT_ID  (obrigatória) ID da conta na Cloudflare
//   CLOUDFLARE_API_TOKEN   (obrigatória) token com permissão Workers AI
//   CLERK_SECRET_KEY       (já existe) valida quem está logado
//
// A verificação de login é a mesma de api/pontuar.ts.

import type { VercelRequest, VercelResponse } from "@vercel/node";
import { extrairUsuarioReq } from "./_lib/auth.js";
import { excedeuLimite } from "./_lib/limiteUsuario.js";
import { executarIa } from "./_lib/ia/executar.js";

const MODELO = "@cf/google/gemma-4-26b-a4b-it";
const LIMITE_POR_MINUTO = 8;
const LIMITE_ANOTACOES = 30;
const LIMITE_CARACTERES = 8000;
const LIMITE_PERGUNTA = 1000;

export const config = { maxDuration: 60 };

interface Anotacao {
  numero: number;
  dia: string;
  texto: string;
}

function montarMensagem(corpo: unknown): string | null {
  const { tarefa, assunto, pergunta, anotacoes } = (corpo ?? {}) as Record<string, unknown>;
  if (typeof assunto !== "string" || typeof pergunta !== "string" || !Array.isArray(anotacoes)) return null;
  if (!pergunta.trim() || pergunta.length > LIMITE_PERGUNTA || assunto.length > 300) return null;
  if (!anotacoes.length || anotacoes.length > LIMITE_ANOTACOES) return null;
  let total = 0;
  const linhas: string[] = [];
  for (const a of anotacoes as Anotacao[]) {
    if (!a || typeof a.texto !== "string" || typeof a.numero !== "number") return null;
    total += a.texto.length;
    linhas.push(tarefa === "caderno" || tarefa === "cards_grifos" ? `- ${a.texto}` : `[${a.numero}] (${String(a.dia).slice(0, 10)}) ${a.texto}`);
  }
  if (total > LIMITE_CARACTERES) return null;
  if (tarefa === "caderno" || tarefa === "cards_grifos") return `Assunto: ${assunto}\n\nAnotações:\n${linhas.join("\n")}`;
  return `Assunto: ${assunto}\n\nAnotações:\n${linhas.join("\n")}\n\nPergunta: ${pergunta.trim()}`;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") return res.status(405).json({ erro: "metodo" });

  if (!process.env.CLERK_SECRET_KEY) {
    return res.status(503).json({ erro: "nao-configurado" });
  }

  const usuario = await extrairUsuarioReq(req);
  if (!usuario) return res.status(401).json({ erro: "login" });
  // Trava geral das IAs. Só o valor "desligado" bloqueia.
  if (process.env.IA_GATEWAY?.trim() === "desligado") return res.status(503).json({ erro: "nao-configurado" });
  if (excedeuLimite(usuario, LIMITE_POR_MINUTO)) return res.status(429).json({ erro: "muitas" });

  const mensagem = montarMensagem(req.body);
  if (!mensagem) return res.status(400).json({ erro: "pedido" });

  const tarefa = (req.body as { tarefa?: unknown })?.tarefa;
  const funcionalidade = tarefa === "caderno" || tarefa === "cards_grifos" ? tarefa : "perguntar";
  const resultado = await executarIa(funcionalidade, mensagem, "cloudflare", MODELO);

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
