// Pede sugestões de card. Este arquivo não cria nem altera card ou anotação.
import { pedirSugestoesDeCards, type CardSugerido, type ErroConectar } from '@/services/ia/sugestao';
import { semelhanca } from '@/lib/integracoes/semelhanca';

export type { CardSugerido };

const MAX_TEXTO = 1500;
const MAX_FRENTES = 10;
const DEZ_MINUTOS = 10 * 60 * 1000;

// Só na memória: somem ao recarregar a página
const respostas = new Map<string, { ate: number; itens: CardSugerido[] }>();
const descartadas = new Map<string, number>();

export function limparMemoriaDeSugestoes() {
  respostas.clear();
  descartadas.clear();
}

const chaveDescarte = (userId: string, texto: string, frente: string) => JSON.stringify([userId, texto, frente]);

export function descartarSugestao(userId: string, texto: string, frente: string, agora = Date.now()) {
  descartadas.set(chaveDescarte(userId, texto, frente), agora + DEZ_MINUTOS);
}

const foiDescartada = (userId: string, texto: string, frente: string, agora: number) =>
  (descartadas.get(chaveDescarte(userId, texto, frente)) ?? 0) > agora;

export type ResultadoSugestoes =
  | { tipo: 'ok'; itens: CardSugerido[] }
  | { tipo: 'curta' }
  | { tipo: 'erro'; codigo: ErroConectar };

export interface PedidoDeSugestoes {
  userId: string;
  texto: string;
  conceito: string;
  /** Frentes dos cards do mesmo sub-baralho, para a IA não repetir. */
  frentes: string[];
  /** Provedores aceitos nas duas chaves. Vazio = nada é enviado. */
  aceitos: () => string[];
}

export async function buscarSugestoes(
  { userId, texto, conceito, frentes, aceitos }: PedidoDeSugestoes,
  pedir: typeof pedirSugestoesDeCards = pedirSugestoesDeCards,
  agora = Date.now(),
): Promise<ResultadoSugestoes> {
  if (!aceitos().length) return { tipo: 'erro', codigo: 'consentimento' };
  const enviado = texto.slice(0, MAX_TEXTO);
  if (enviado.trim().split(/\s+/).length < 3) return { tipo: 'curta' };
  const existentes = frentes
    .map((f) => f.trim().slice(0, 60))
    .filter(Boolean)
    .slice(0, MAX_FRENTES);

  const chave = JSON.stringify([userId, enviado, conceito, existentes]);
  const guardada = respostas.get(chave);
  let itens = guardada && guardada.ate > agora ? guardada.itens : null;

  if (!itens) {
    const r = await pedir(enviado, conceito.slice(0, 80), existentes, aceitos());
    if (r.tipo === 'erro') return r;
    // Desligou no meio do caminho: não mostra
    if (!aceitos().length) return { tipo: 'erro', codigo: 'consentimento' };
    itens = r.dados
      .filter((c) => c.frente.trim() && c.verso.trim())
      .slice(0, 3)
      // Duas sugestões iguais viram uma
      .filter((c, i, todas) => todas.findIndex((o) => semelhanca(o.frente, c.frente) === 1) === i);
    respostas.set(chave, { ate: agora + DEZ_MINUTOS, itens });
  }

  return { tipo: 'ok', itens: itens.filter((c) => !foiDescartada(userId, texto, c.frente, agora)) };
}
