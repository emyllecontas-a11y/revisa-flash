async function obterTokenClerk(): Promise<string | null> {
  try {
    const clerk = (globalThis as unknown as { Clerk?: { session?: { getToken?: () => Promise<string | null> } } }).Clerk;
    return (await clerk?.session?.getToken?.()) ?? null;
  } catch {
    return null;
  }
}

export const sugestaoConceitos = async (nota: { texto: string }) => {
  const token = await obterTokenClerk();
  if (!token) return [];
  
  try {
    const resposta = await fetch('/api/conceitos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ tarefa: 'conceitos', nota }),
      signal: AbortSignal.timeout(15000),
    });
    
    if (!resposta.ok) return [];
    const corpo = (await resposta.json().catch(() => ({}))) as { resultado?: any };
    return corpo.resultado ?? [];
  } catch {
    return [];
  }
};
