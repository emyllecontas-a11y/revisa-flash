// Assistente dentro do Modo aula: espera a pausa longa e decide o que fazer com a frase.
// Nada aqui grava: quem grava é a tela (anotação) ou o clique no cartão.
import type { ContextoDaTela } from './contextoDaTela';
import { entenderComContexto, lerAceiteVoz, type PedidoRico } from './entenderComContexto';
import { ehMotivoDeErro } from './intencoesV3';

/** Silêncio que encerra um pedido falado. */
export const PAUSA_LONGA_MS = 2500;

export function criarEsperaDePausa(onFrase: (frase: string) => void, ms = PAUSA_LONGA_MS) {
  let partes: string[] = [];
  let relogio: ReturnType<typeof setTimeout> | null = null;

  const parar = () => {
    if (relogio !== null) clearTimeout(relogio);
    relogio = null;
  };
  /** Devolve o que foi juntado e esvazia, sem avisar ninguém. */
  const retirar = () => {
    parar();
    const frase = partes.join(' ').trim();
    partes = [];
    return frase;
  };
  const enviar = () => {
    const frase = retirar();
    if (frase) onFrase(frase);
  };

  return {
    /** `novo` = trecho já confirmado; `parcial` = ainda está falando. */
    ouvir(novo: string, parcial: string) {
      if (novo) partes.push(novo);
      parar();
      if (!parcial && partes.length) relogio = setTimeout(enviar, ms);
    },
    enviar,
    retirar,
  };
}

export type RespostaNaAula = { pedido: PedidoRico } | { aviso: string };

const NAO_RECONHECI = 'Não reconheci um pedido. Salvei o que você disse como anotação.';

export async function interpretarNaAula(
  userId: string,
  frase: string,
  contexto: ContextoDaTela,
  entender: typeof entenderComContexto = entenderComContexto,
): Promise<RespostaNaAula> {
  if (!lerAceiteVoz(userId).length) {
    return { aviso: 'O assistente estendido está desligado. Salvei como anotação.' };
  }
  // "errei ..." abre o cartão do erro sem usar IA, como no assistente geral
  if (ehMotivoDeErro(frase)) return { pedido: { intencao: 'motivo_erro', conceito: null, justificativa: null } };
  try {
    const r = await entender(userId, frase, contexto);
    if (r && 'intencao' in r) return { pedido: r };
    return { aviso: r ? `${r.aviso} Salvei como anotação.` : NAO_RECONHECI };
  } catch {
    return { aviso: NAO_RECONHECI };
  }
}
