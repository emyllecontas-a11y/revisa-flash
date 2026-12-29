// Cliente de /api/conceitos. Nunca lança e nada daqui é escrito no console.
export interface ConceitoIa {
  nome: string;
  sinonimos: string[];
  amplos: string[];
}

export interface RelacaoIa {
  n: number;
  tipo: string;
  sentido: 'nova_para_candidata' | 'candidata_para_nova';
  confianca: number;
  justificativa: string;
}

export type ErroConectar =
  | 'desligada'
  | 'consentimento'
  | 'limite_diario'
  | 'limite_complementos'
  | 'limite_cards'
  | 'muitas'
  | 'sem_internet'
  | 'erro';

export type Resposta<T> = { tipo: 'ok'; dados: T } | { tipo: 'erro'; codigo: ErroConectar };

export interface EstadoDaIa {
  ativo: boolean;
  provedores: string[];
}

async function obterTokenClerk(): Promise<string | null> {
  try {
    const clerk = (globalThis as unknown as { Clerk?: { session?: { getToken?: () => Promise<string | null> } } }).Clerk;
    return (await clerk?.session?.getToken?.()) ?? null;
  } catch {
    return null;
  }
}

const semInternet = () => typeof navigator !== 'undefined' && navigator.onLine === false;

async function chamar(corpo: object, prazoMs = 60000): Promise<Resposta<unknown>> {
  if (semInternet()) return { tipo: 'erro', codigo: 'sem_internet' };
  const token = await obterTokenClerk();
  if (!token) return { tipo: 'erro', codigo: 'erro' };
  try {
    const resposta = await fetch('/api/conceitos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(prazoMs),
    });
    const json = (await resposta.json().catch(() => ({}))) as { erro?: unknown };
    if (resposta.ok) return { tipo: 'ok', dados: json };
    if (json.erro === 'nao-configurado') return { tipo: 'erro', codigo: 'desligada' };
    if (json.erro === 'consentimento') return { tipo: 'erro', codigo: 'consentimento' };
    if (json.erro === 'limite-diario') return { tipo: 'erro', codigo: 'limite_diario' };
    if (json.erro === 'limite-complementos') return { tipo: 'erro', codigo: 'limite_complementos' };
    if (json.erro === 'limite-cards') return { tipo: 'erro', codigo: 'limite_cards' };
    if (json.erro === 'muitas') return { tipo: 'erro', codigo: 'muitas' };
    return { tipo: 'erro', codigo: 'erro' };
  } catch {
    return { tipo: 'erro', codigo: semInternet() ? 'sem_internet' : 'erro' };
  }
}

/** Diz se a IA está ligada no servidor. Não chama nenhum provedor. */
export async function estadoDaIa(): Promise<EstadoDaIa> {
  const r = await chamar({ tarefa: 'estado' });
  const dados = r.tipo === 'ok' ? (r.dados as Partial<EstadoDaIa>) : null;
  const provedores = Array.isArray(dados?.provedores) ? dados.provedores.filter((p) => typeof p === 'string') : [];
  return { ativo: dados?.ativo === true && provedores.length > 0, provedores };
}

async function lista<T>(corpo: object, valido: (item: any) => boolean, prazoMs?: number): Promise<Resposta<T[]>> {
  const r = await chamar(corpo, prazoMs);
  if (r.tipo === 'erro') return r;
  const resultado = (r.dados as { resultado?: unknown }).resultado;
  return Array.isArray(resultado) && resultado.every((i) => i && valido(i))
    ? { tipo: 'ok', dados: resultado as T[] }
    : { tipo: 'erro', codigo: 'erro' };
}

export const pedirConceitos = (texto: string, nomes: string[], aceitos: string[]) =>
  lista<ConceitoIa>(
    { tarefa: 'conceitos', nota: { texto }, nomes, aceitos },
    (i) => typeof i.nome === 'string' && Array.isArray(i.sinonimos) && Array.isArray(i.amplos),
  );

export const pedirRelacoes = (texto: string, candidatas: { n: number; texto: string }[], aceitos: string[]) =>
  lista<RelacaoIa>(
    { tarefa: 'relacoes', nota: { texto }, candidatas, aceitos },
    (i) => Number.isInteger(i.n) && typeof i.tipo === 'string' && typeof i.confianca === 'number',
  );

export const pedirComplementos = (texto: string, relacionadas: string[], aceitos: string[]) =>
  lista<string>(
    { tarefa: 'complementos', nota: { texto }, relacionadas, aceitos },
    (i) => typeof i === 'string',
  );

export interface CardSugerido {
  frente: string;
  verso: string;
}

export const pedirSugestoesDeCards = (texto: string, conceito: string, frentes: string[], aceitos: string[]) =>
  lista<CardSugerido>(
    { tarefa: 'sugerir_cards', nota: { texto }, conceito, frentes, aceitos },
    (i) => typeof i.frente === 'string' && typeof i.verso === 'string',
    20000,
  );

/** Mantida da Z2: devolve lista vazia em qualquer falha. */
export const sugestaoConceitos = async (nota: { texto: string }, aceitos: string[] = []) => {
  const r = await pedirConceitos(nota.texto, [], aceitos);
  return r.tipo === 'ok' ? r.dados : [];
};
