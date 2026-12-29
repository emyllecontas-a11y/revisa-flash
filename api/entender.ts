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
import { reservarCota } from "./_lib/ia/cotas.js";
import { lerRico, montarPedidoRico } from "./_lib/ia/entenderRico.js";

const MODELO = "@cf/google/gemma-4-26b-a4b-it";
const LIMITE_POR_MINUTO = 8;
const LIMITE_FRASE = 300;
// Balde próprio do assistente estendido: 1000 unidades / 9 = 111 chamadas por dia (teto de 120).
const UNIDADES_RICO = 9;

export const config = { maxDuration: 30 };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") return res.status(405).json({ erro: "metodo" });

  if (!process.env.CLERK_SECRET_KEY) {
    return res.status(503).json({ erro: "nao-configurado" });
  }

  const usuario = await extrairUsuarioReq(req);
  if (!usuario) return res.status(401).json({ erro: "login" });
  const corpo = (req.body ?? {}) as { tarefa?: unknown; frase?: unknown; contexto?: unknown; aceitos?: unknown };
  // Estendido: só com IA_GATEWAY=ligado e as credenciais da Cloudflare
  const estendido =
    process.env.IA_GATEWAY?.trim() === "ligado" &&
    !!process.env.CLOUDFLARE_ACCOUNT_ID?.trim() &&
    !!process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (corpo.tarefa === "estado") {
    return res.status(200).json({ provedores: estendido ? ["cloudflare"] : [] });
  }

  // Trava geral das IAs. Só o valor "desligado" bloqueia.
  if (process.env.IA_GATEWAY?.trim() === "desligado") return res.status(503).json({ erro: "nao-configurado" });

  if (excedeuLimite(usuario, LIMITE_POR_MINUTO)) return res.status(429).json({ erro: "muitas" });

  if (corpo.tarefa === "rico") {
    if (!estendido) return res.status(503).json({ erro: "nao-configurado" });
    if (!Array.isArray(corpo.aceitos) || !corpo.aceitos.includes("cloudflare")) {
      return res.status(403).json({ erro: "consentimento" });
    }
    const pedido = montarPedidoRico(corpo.frase, corpo.contexto);
    if (!pedido) return res.status(400).json({ erro: "pedido" });
    // Falha fechado: sem reservar a cota, nada é enviado
    const reservou = await reservarCota(`voz:${usuario}`, UNIDADES_RICO).catch(() => false);
    if (!reservou) return res.status(429).json({ erro: "limite-diario" });
    const r = await executarIa("entender_rico", pedido.mensagem, "cloudflare", MODELO);
    const lido = r.sucesso ? lerRico(r.texto, `${pedido.frase} ${Object.values(pedido.contexto).join(" ")}`) : null;
    return lido ? res.status(200).json({ resultado: lido }) : res.status(502).json({ erro: "ia" });
  }

  const { frase } = corpo;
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
