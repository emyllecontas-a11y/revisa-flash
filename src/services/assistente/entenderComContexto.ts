// Assistente estendido: aceite, chamada a /api/entender com o contexto e cache em memória.
import type { ContextoDaTela } from './contextoDaTela';

export type Intencao =
  | 'duvida' | 'pesquisar_depois' | 'anexar_a_nota'
  | 'motivo_erro' | 'criar_nota_conceito' | 'abrir_nota_existente' | 'ligar_notas';
export interface PedidoRico { intencao: Intencao; conceito: string | null; justificativa: string | null }
export type Rico = PedidoRico | { aviso: string } | null;

const INTENCOES: string[] = [
  'duvida', 'pesquisar_depois', 'anexar_a_nota',
  'motivo_erro', 'criar_nota_conceito', 'abrir_nota_existente', 'ligar_notas',
];
const DEZ_MIN = 600_000;
const chave = (userId: string) => `revisaflash_voz_estendido_${userId}`;
const cache = new Map<string, { quando: number; pedido: PedidoRico }>();
const recusados = new Map<string, number>();

/** Provedores aceitos. Lista vazia = desligado (padrão). */
export function lerAceiteVoz(userId: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(chave(userId)) ?? '[]');
    return Array.isArray(v) ? v.filter((p) => typeof p === 'string') : [];
  } catch {
    return [];
  }
}

export function gravarAceiteVoz(userId: string, provedores: string[]) {
  try {
    localStorage.setItem(chave(userId), JSON.stringify(provedores));
  } catch {
    // sem armazenamento: continua desligado
  }
}

/** "Recusar": o mesmo trecho não é sugerido de novo por 10 minutos. */
export const recusar = (userId: string, frase: string) => void recusados.set(`${userId}|${frase}`, Date.now());

async function chamar(corpo: object): Promise<{ ok: boolean; dados: any }> {
  const clerk = (globalThis as any).Clerk;
  const token = await clerk?.session?.getToken?.();
  if (!token) return { ok: false, dados: {} };
  const r = await fetch('/api/entender', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(corpo),
    signal: AbortSignal.timeout(20000),
  });
  return { ok: r.ok, dados: await r.json().catch(() => ({})) };
}

export async function provedoresAtivos(): Promise<string[]> {
  try {
    const { ok, dados } = await chamar({ tarefa: 'estado' });
    return ok && Array.isArray(dados.provedores) ? dados.provedores : [];
  } catch {
    return [];
  }
}

/** null = seguir pelo assistente de sempre. */
export async function entenderComContexto(userId: string, frase: string, contexto: ContextoDaTela): Promise<Rico> {
  const aceitos = lerAceiteVoz(userId);
  if (!aceitos.length || !navigator.onLine || frase.length > 400) return null;
  const trecho = `${userId}|${frase}`;
  if (Date.now() - (recusados.get(trecho) ?? 0) < DEZ_MIN) return { aviso: 'Você descartou esse pedido há pouco.' };
  const id = `${trecho}|${JSON.stringify(contexto)}`;
  const guardado = cache.get(id);
  if (guardado && Date.now() - guardado.quando < DEZ_MIN) return guardado.pedido;
  try {
    const { ok, dados } = await chamar({ tarefa: 'rico', frase, contexto, aceitos });
    if (dados.erro === 'limite-diario') return { aviso: 'A cota grátis do assistente estendido acabou por hoje. Nada foi cobrado.' };
    if (!ok || !INTENCOES.includes(dados.resultado?.intencao)) return null;
    const pedido = dados.resultado as PedidoRico;
    cache.set(id, { quando: Date.now(), pedido });
    return pedido;
  } catch {
    return null;
  }
}
