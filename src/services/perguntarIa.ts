// Chama /api/perguntar (Gemma 4 na Cloudflare). Nada daqui é escrito no console.
export type CodigoErroPergunta = 'nao_configurada' | 'limite_diario' | 'sem_internet' | 'erro';

export type RespostaDaPergunta =
  | { tipo: 'ok'; texto: string }
  | { tipo: 'erro'; codigo: CodigoErroPergunta; mensagem?: string };

async function obterTokenClerk(): Promise<string | null> {
  try {
    const clerk = (globalThis as unknown as { Clerk?: { session?: { getToken?: () => Promise<string | null> } } }).Clerk;
    return (await clerk?.session?.getToken?.()) ?? null;
  } catch {
    return null;
  }
}

export async function perguntarIa(
  dados: { tarefa?: 'caderno' | 'cards_grifos'; assunto: string; pergunta: string; anotacoes: { numero: number; dia: string; texto: string }[] },
  cancelar: AbortSignal,
): Promise<RespostaDaPergunta> {
  const token = await obterTokenClerk();
  if (!token) return { tipo: 'erro', codigo: 'erro', mensagem: 'Sua sessão expirou. Entre na conta de novo.' };

  const controle = new AbortController();
  const abortar = () => controle.abort();
  cancelar.addEventListener('abort', abortar);
  const limite = setTimeout(abortar, 60000);
  try {
    const resposta = await fetch('/api/perguntar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(dados),
      signal: controle.signal,
    });
    const corpo = (await resposta.json().catch(() => ({}))) as { texto?: unknown; erro?: unknown };
    if (resposta.ok && typeof corpo.texto === 'string' && corpo.texto.trim()) return { tipo: 'ok', texto: corpo.texto };
    if (corpo.erro === 'nao-configurado') return { tipo: 'erro', codigo: 'nao_configurada' };
    if (corpo.erro === 'limite-diario') return { tipo: 'erro', codigo: 'limite_diario' };
    if (corpo.erro === 'muitas') return { tipo: 'erro', codigo: 'erro', mensagem: 'Muitas perguntas seguidas. Espere um minuto.' };
    if (corpo.erro === 'credencial') {
      return { tipo: 'erro', codigo: 'erro', mensagem: 'A IA recusou as credenciais. Confira a configuração.' };
    }
    return { tipo: 'erro', codigo: 'erro' };
  } catch {
    return navigator.onLine
      ? { tipo: 'erro', codigo: 'erro', mensagem: 'A resposta demorou demais ou a conexão falhou.' }
      : { tipo: 'erro', codigo: 'sem_internet' };
  } finally {
    clearTimeout(limite);
    cancelar.removeEventListener('abort', abortar);
  }
}
