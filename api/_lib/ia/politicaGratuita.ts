// api/_lib/ia/politicaGratuita.ts

import type { ProvedorIa } from "./tipos.js";
import { modeloPermitido } from "./catalogo.js";

export interface OpcoesValidacaoPolitica {
  provedor: ProvedorIa;
  modelo: string;
  openrouterModelo?: string;
  cloudflareTemAIgnitionOuGatewayCreditos?: boolean;
  geminiTemGroundingAtivo?: boolean;
  custoEstimadoPercentual?: number; // margem em relação ao limite gratuito
}

export function validarPoliticaGratuita(opcoes: OpcoesValidacaoPolitica): boolean {
  // 1. Catálogo no código
  if (!modeloPermitido(opcoes.provedor, opcoes.modelo)) {
    return false;
  }

  // 2. OpenRouter exige sufixo :free
  if (opcoes.provedor === "openrouter" && opcoes.openrouterModelo) {
    if (!opcoes.openrouterModelo.endsWith(":free")) {
      return false;
    }
  }

  // 3. Cloudflare sem créditos de AI Gateway / AI ignition extras cobrados (precisa ser plano gratuito nativo)
  if (opcoes.provedor === "cloudflare" && opcoes.cloudflareTemAIgnitionOuGatewayCreditos) {
    return false;
  }

  // 4. Gemini sem grounding ativo (grounding consome créditos pagos na GCP)
  if (opcoes.provedor === "gemini" && opcoes.geminiTemGroundingAtivo) {
    return false;
  }

  // 5. Margem de 90% (custo estimado não pode ultrapassar 90% do teto gratuito)
  if (opcoes.custoEstimadoPercentual !== undefined && opcoes.custoEstimadoPercentual > 90) {
    return false;
  }

  return true;
}
