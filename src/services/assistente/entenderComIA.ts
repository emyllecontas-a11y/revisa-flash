// Chama /api/entender só para frases que os comandos fixos não reconheceram.
// A IA não executa nada: a resposta dela vira um dos comandos fixos do assistente.
import { interpretarComando, normalizarFrase, telaPedida } from '@/lib/assistente/interpretarComando';

export type Entendimento = { comando: string } | { aviso: string } | null;

const FIXOS: Record<string, string> = {
  resumo: 'resumo',
  tarefas_hoje: 'o que fazer hoje',
  revisar: 'revisar',
  atrasados: 'atrasados',
  ajuda: 'ajuda',
};

/** Só aceita ações da lista. Qualquer outra resposta vira "não entendi". */
export function comandoDaResposta(texto: string): string | null {
  try {
    const { acao, alvo, desde } = JSON.parse(texto.match(/\{[\s\S]*\}/)?.[0] ?? '') as {
      acao?: unknown;
      alvo?: unknown;
      desde?: unknown;
    };
    if (typeof acao !== 'string') return null;
    if (Object.prototype.hasOwnProperty.call(FIXOS, acao)) return FIXOS[acao];
    const nome = typeof alvo === 'string' ? normalizarFrase(alvo) : '';
    if (acao === 'reorganizar') {
      if (!nome) return 'reorganizar';
      const ponto = typeof desde === 'string' ? normalizarFrase(desde) : '';
      return `reorganizar ${nome}${ponto ? ` desde ${ponto}` : ''}`;
    }
    if (!nome) return null;
    if (acao === 'abrir_tela') return telaPedida(`abrir ${nome}`) ? `abrir ${nome}` : null;
    if (acao !== 'estudar') return null;
    const comando = `estudar ${nome}`;
    return interpretarComando(comando) === 'estudar' ? comando : null;
  } catch {
    return null;
  }
}

async function obterTokenClerk(): Promise<string | null> {
  try {
    const clerk = (globalThis as unknown as { Clerk?: { session?: { getToken?: () => Promise<string | null> } } }).Clerk;
    return (await clerk?.session?.getToken?.()) ?? null;
  } catch {
    return null;
  }
}

export async function entenderComIA(frase: string): Promise<Entendimento> {
  if (!navigator.onLine || frase.length > 300) return null;
  const token = await obterTokenClerk();
  if (!token) return null;
  try {
    const resposta = await fetch('/api/entender', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ frase }),
      signal: AbortSignal.timeout(20000),
    });
    const corpo = (await resposta.json().catch(() => ({}))) as { texto?: unknown; erro?: unknown };
    if (resposta.ok && typeof corpo.texto === 'string') {
      const comando = comandoDaResposta(corpo.texto);
      return comando ? { comando } : null;
    }
    if (corpo.erro === 'limite-diario') return { aviso: 'A cota grátis da IA acabou por hoje. Os comandos de sempre continuam funcionando.' };
    if (corpo.erro === 'muitas') return { aviso: 'Muitos pedidos seguidos. Espere um minuto.' };
    if (corpo.erro === 'credencial') return { aviso: 'A Cloudflare recusou o token ou o ID da conta. Confira os dois na Vercel.' };
    if (corpo.erro === 'nao-configurado') return { aviso: 'A IA ainda não está configurada na Vercel.' };
    return { aviso: 'Não consegui falar com a IA agora. Tente de novo ou use um dos exemplos.' };
  } catch {
    return { aviso: 'A IA demorou demais ou a conexão falhou.' };
  }
}
