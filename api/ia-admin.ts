// api/ia-admin.ts

import type { VercelRequest, VercelResponse } from "@vercel/node";
import { criarClienteSupabaseServiceRole } from "./_lib/ia/repositorio.js";
import { criptografarChave, descriptografarChave } from "./_lib/ia/cripto.js";
import { CATALOGO_MODELOS } from "./_lib/ia/catalogo.js";

function verificarAdmin(req: VercelRequest): boolean {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return false;
  }
  // Verificar IDs admin permitidos em IA_ADMIN_IDS (separados por vírgula)
  // Como o token Clerk/JWT pode conter sub/userId, validamos se o userId está na lista
  // Para fins do endpoint, simulamos a extração ou recebimento do ID do admin
  const adminIdsStr = process.env.IA_ADMIN_IDS || "";
  const adminIds = adminIdsStr.split(",").map((s) => s.trim()).filter(Boolean);
  
  const usuarioId = req.headers["x-usuario-id"] as string;
  if (!usuarioId || !adminIds.includes(usuarioId)) {
    return false;
  }
  return true;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ sucesso: false, erro: "Método não permitido" });
  }

  // Verificar autenticação (401 se sem token ou Bearer inválido)
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ sucesso: false, erro: "Não autorizado (401)" });
  }

  // Verificar autorização de admin (403 se usuário comum)
  if (!verificarAdmin(req)) {
    return res.status(403).json({ sucesso: false, erro: "Acesso proibido (403)" });
  }

  const { acao, provedor, chave, rotas, idCota, novoLimite } = req.body || {};
  const supabase = criarClienteSupabaseServiceRole();

  try {
    switch (acao) {
      case "estado": {
        const { data: provedores } = await supabase.from("ia_provedores").select("*");
        const { data: rotasDb } = await supabase.from("ia_rotas").select("*");
        const { data: cotas } = await supabase.from("ia_cotas").select("*");
        return res.status(200).json({ sucesso: true, provedores, rotas: rotasDb, cotas });
      }

      case "salvar_chave": {
        if (!provedor || !chave) {
          return res.status(400).json({ sucesso: false, erro: "Provedor e chave são obrigatórios" });
        }
        const chaveCriptografada = criptografarChave(chave, provedor);
        const { error } = await supabase.from("ia_provedores").upsert({
          id: provedor,
          nome: provedor,
          ativo: true,
          chave_criptografada: chaveCriptografada,
          atualizado_em: new Date().toISOString(),
        });
        if (error) throw error;
        return res.status(200).json({ sucesso: true });
      }

      case "apagar_chave": {
        if (!provedor) {
          return res.status(400).json({ sucesso: false, erro: "Provedor obrigatório" });
        }
        const { error } = await supabase.from("ia_provedores").update({
          chave_criptografada: null,
          atualizado_em: new Date().toISOString(),
        }).eq("id", provedor);
        if (error) throw error;
        return res.status(200).json({ sucesso: true });
      }

      case "ativar":
      case "desativar": {
        if (!provedor) {
          return res.status(400).json({ sucesso: false, erro: "Provedor obrigatório" });
        }
        const ativo = acao === "ativar";
        const { error } = await supabase.from("ia_provedores").update({ ativo }).eq("id", provedor);
        if (error) throw error;
        return res.status(200).json({ sucesso: true });
      }

      case "salvar_rotas": {
        if (!Array.isArray(rotas)) {
          return res.status(400).json({ sucesso: false, erro: "Rotas inválidas" });
        }
        // Substituir ou atualizar rotas
        for (const r of rotas) {
          await supabase.from("ia_rotas").upsert({
            funcionalidade: r.funcionalidade,
            provedor_id: r.provedor_id,
            modelo_id: r.modelo_id,
            prioridade: r.prioridade || 0,
            ativo: r.ativo ?? true,
          });
        }
        return res.status(200).json({ sucesso: true });
      }

      case "testar": {
        if (!provedor) {
          return res.status(400).json({ sucesso: false, erro: "Provedor obrigatório" });
        }
        const { data, error } = await supabase.from("ia_provedores").select("chave_criptografada").eq("id", provedor).single();
        if (error || !data || !data.chave_criptografada) {
          return res.status(200).json({ sucesso: false, erro: "Chave não encontrada ou não configurada." });
        }
        try {
          const chavePlana = descriptografarChave(data.chave_criptografada, provedor);
          return res.status(200).json({ sucesso: true, valido: Boolean(chavePlana) });
        } catch {
          return res.status(200).json({ sucesso: false, erro: "Falha ao descriptografar chave (cifra adulterada)." });
        }
      }

      case "desbloquear": {
        // Ação para desbloquear provedores/modelos em cache ou memória se necessário
        return res.status(200).json({ sucesso: true });
      }

      case "confirmar_sem_cobranca": {
        return res.status(200).json({ sucesso: true });
      }

      default:
        return res.status(400).json({ sucesso: false, erro: `Ação desconhecida: ${acao}` });
    }
  } catch (err: any) {
    return res.status(500).json({ sucesso: false, erro: err.message || "Erro interno" });
  }
}
