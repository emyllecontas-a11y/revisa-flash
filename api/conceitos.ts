// api/conceitos.ts
//
// Conceitos e relações entre anotações. Desligado por padrão: só funciona com
// IA_GATEWAY=ligado na Vercel. O texto das anotações nunca é registrado em log.
//
// Tarefas: "estado" (não chama IA), "conceitos", "relacoes", "complementos" e "sugerir_cards".

import type { VercelRequest, VercelResponse } from "@vercel/node";
import { extrairUsuarioReq } from "./_lib/auth.js";
import { excedeuLimite } from "./_lib/limiteUsuario.js";
import { executarIa } from "./_lib/ia/executar.js";
import { concluirCota, reservarCota } from "./_lib/ia/cotas.js";
import {
  lerComplementos, lerConceitos, lerRelacoes, lerSugestoes, montarPedido, rotasDeNotas,
} from "./_lib/ia/conectar.js";

const LIMITE_POR_MINUTO = 8;
// A cota padrão no banco é 1000 unidades por dia: 25 por chamada = 40 chamadas por usuária.
const UNIDADES_POR_CHAMADA = 25;
// "complementos" tem um segundo balde: 100 das 1000 unidades = 10 por dia.
const UNIDADES_POR_COMPLEMENTO = 100;
// "sugerir_cards": 50 das 1000 unidades = 20 por dia.
const UNIDADES_POR_SUGESTAO = 50;

/** Tarefas com um segundo limite diário, além do geral. */
const LIMITES_PROPRIOS: Partial<Record<string, { balde: string; unidades: number; erro: string }>> = {
  complementos: { balde: "complementos", unidades: UNIDADES_POR_COMPLEMENTO, erro: "limite-complementos" },
  sugerir_cards: { balde: "cards", unidades: UNIDADES_POR_SUGESTAO, erro: "limite-cards" },
};

export const config = { maxDuration: 60 };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") return res.status(405).json({ erro: "metodo" });

  if (!process.env.CLERK_SECRET_KEY) {
    return res.status(503).json({ erro: "nao-configurado" });
  }

  const usuario = await extrairUsuarioReq(req);
  if (!usuario) return res.status(401).json({ erro: "login" });

  const ligado = process.env.IA_GATEWAY?.trim() === "ligado";
  const rotas = ligado ? rotasDeNotas() : [];
  const corpo = (req.body ?? {}) as { tarefa?: unknown; aceitos?: unknown };

  if (corpo.tarefa === "estado") {
    const provedores = [...new Set(rotas.map((r) => r.provedor))];
    return res.status(200).json({ ativo: provedores.length > 0, provedores });
  }

  if (!rotas.length) return res.status(503).json({ erro: "nao-configurado" });
  if (excedeuLimite(`conectar:${usuario}`, LIMITE_POR_MINUTO)) return res.status(429).json({ erro: "muitas" });

  const pedido = montarPedido(req.body);
  if (!pedido) return res.status(400).json({ erro: "pedido" });

  // Só passa por provedores que a usuária aceitou
  const aceitos = Array.isArray(corpo.aceitos) ? corpo.aceitos : [];
  // Sugestão de card só vai à Cloudflare: a política de dados das outras ainda não foi conferida
  const permitidas = rotas
    .filter((r) => aceitos.includes(r.provedor))
    .filter((r) => pedido.tarefa !== "sugerir_cards" || r.provedor === "cloudflare")
    .slice(0, 2);
  if (!permitidas.length) return res.status(403).json({ erro: "consentimento" });

  try {
    // Falha fechado: sem conseguir reservar cota, nada é enviado
    if (!(await reservarCota(`conectar:${usuario}`, UNIDADES_POR_CHAMADA))) {
      return res.status(429).json({ erro: "limite-diario" });
    }
    const proprio = LIMITES_PROPRIOS[pedido.tarefa];
    if (proprio && !(await reservarCota(`${proprio.balde}:${usuario}`, proprio.unidades))) {
      // Nada será enviado: devolve a unidade do limite geral
      await concluirCota(`conectar:${usuario}`, UNIDADES_POR_CHAMADA, 0);
      return res.status(429).json({ erro: proprio.erro });
    }
  } catch {
    return res.status(503).json({ erro: "nao-configurado" });
  }

  let codigo = "ia";
  for (const rota of permitidas) {
    const resultado = await executarIa(pedido.tarefa, pedido.mensagem, rota.provedor, rota.modelo);
    if (resultado.sucesso) {
      const lido =
        pedido.tarefa === "conceitos"
          ? lerConceitos(resultado.texto)
          : pedido.tarefa === "relacoes"
            ? lerRelacoes(resultado.texto, pedido.total)
            : pedido.tarefa === "complementos"
              ? lerComplementos(resultado.texto, pedido.ficha ?? "")
              : lerSugestoes(resultado.texto, pedido.ficha ?? "");
      if (lido) return res.status(200).json({ resultado: lido });
      codigo = "saida";
      continue;
    }
    const erro = resultado.erro.codigo;
    if (erro === "pedido_invalido" || erro === "conteudo_bloqueado") break;
    codigo = erro === "cota_diaria" || erro === "limite_curto" ? "limite-diario" : "ia";
  }

  return res.status(codigo === "limite-diario" ? 429 : 502).json({ erro: codigo });
}
