// api/_lib/ia/executar.ts

import type { FuncionalidadeIa, ResultadoIa, ProvedorIa } from "./tipos.js";
import { CONFIGURACOES_FUNCIONALIDADE } from "./funcionalidades.js";
import { CATALOGO_MODELOS } from "./catalogo.js";
import { validarPoliticaGratuita } from "./politicaGratuita.js";
import { adaptadorCloudflare } from "./provedores/cloudflare.js";
import { adaptadorGemini } from "./provedores/gemini.js";
import { adaptadorGroq } from "./provedores/groq.js";
import { adaptadorOpenrouter } from "./provedores/openrouter.js";

const ADAPTADORES = {
  cloudflare: adaptadorCloudflare,
  gemini: adaptadorGemini,
  groq: adaptadorGroq,
  openrouter: adaptadorOpenrouter,
};

const COOLDOWNS = new Map<string, number>();
const BLOQUEIOS = new Map<string, number>();

export function resetarEstadoProvedoresParaTestes() {
  COOLDOWNS.clear();
  BLOQUEIOS.clear();
}

export function marcarProvedorBloqueado(provedor: ProvedorIa, modelo: string) {
  BLOQUEIOS.set(`${provedor}:${modelo}`, Date.now() + 300000); // 5 min
}

export function marcarProvedorCooldown(provedor: ProvedorIa, modelo: string) {
  COOLDOWNS.set(`${provedor}:${modelo}`, Date.now() + 60000); // 1 min
}

export function estaDisponivel(provedor: ProvedorIa, modelo: string): boolean {
  const chave = `${provedor}:${modelo}`;
  const bloqueio = BLOQUEIOS.get(chave);
  if (bloqueio && Date.now() < bloqueio) return false;
  const cooldown = COOLDOWNS.get(chave);
  if (cooldown && Date.now() < cooldown) return false;
  return true;
}

export async function executarIa(
  funcionalidade: FuncionalidadeIa,
  promptOrMessages: string | Array<{ role: string; content: string }>,
  provedorPretendido?: ProvedorIa,
  modeloPretendido?: string,
): Promise<ResultadoIa> {
  const config = CONFIGURACOES_FUNCIONALIDADE[funcionalidade];
  if (!config) {
    return {
      sucesso: false,
      erro: {
        codigo: "pedido_invalido",
        mensagem: `Funcionalidade desconhecida: ${funcionalidade}`,
      },
    };
  }

  // Filtrar candidatos elegíveis (respeitando ativo=true se não especificado)
  const candidatos = CATALOGO_MODELOS.filter((m) => {
    if (!provedorPretendido && !modeloPretendido && m.ativo === false) return false;
    if (provedorPretendido && m.provedor !== provedorPretendido) return false;
    if (modeloPretendido && m.modelo !== modeloPretendido) return false;
    return true;
  });

  if (candidatos.length === 0) {
    return {
      sucesso: false,
      erro: {
        codigo: "modelo_indisponivel",
        mensagem: "Nenhum modelo elegível encontrado no catálogo.",
      },
    };
  }

  let tentativas = 0;
  const maxTentativas = 3;
  let ultimoErro: any = null;

  for (const c of candidatos) {
    if (tentativas >= maxTentativas) break;

    // Verificar política gratuita
    const valida = validarPoliticaGratuita({
      provedor: c.provedor,
      modelo: c.modelo,
    });

    if (!valida) continue;

    // Verificar se provedor está bloqueado ou em cooldown
    if (!estaDisponivel(c.provedor, c.modelo)) continue;

    if (!(c.provedor in ADAPTADORES)) continue;
    const adaptador = ADAPTADORES[c.provedor as keyof typeof ADAPTADORES];
    if (!adaptador) continue;

    tentativas++;
    const resultado = await adaptador.executar(c.modelo, promptOrMessages, config);

    if (resultado.sucesso) {
      if (config.validador && !config.validador(resultado.texto)) {
        marcarProvedorCooldown(c.provedor, c.modelo);
        ultimoErro = {
          codigo: "saida_invalida",
          mensagem: "Validador de saída rejeitou o texto.",
          provedor: c.provedor,
          modelo: c.modelo,
        };
        continue;
      }
      return resultado;
    } else {
      ultimoErro = resultado.erro;
      if (resultado.erro.codigo === "pagamento" || resultado.erro.codigo === "autenticacao") {
        marcarProvedorBloqueado(c.provedor, c.modelo);
      } else {
        marcarProvedorCooldown(c.provedor, c.modelo);
      }
    }
  }

  return {
    sucesso: false,
    erro: ultimoErro || {
      codigo: "modelo_indisponivel",
      mensagem: "Todas as rotas elegíveis falharam ou foram puladas pela política.",
    },
  };
}
