// api/_lib/limiteUsuario.ts

const usoPorUsuario = new Map<string, number[]>();

/**
 * Verifica se o usuário excedeu o limite de requisições por minuto.
 * Mantém contagem em memória por instância.
 */
export function excedeuLimite(usuario: string, limitePorMinuto: number): boolean {
  const agora = Date.now();
  const recentes = (usoPorUsuario.get(usuario) ?? []).filter((t) => agora - t < 60_000);
  recentes.push(agora);
  usoPorUsuario.set(usuario, recentes);
  if (usoPorUsuario.size > 500) {
    for (const [chave, tempos] of usoPorUsuario) {
      if (tempos.every((t) => agora - t >= 60_000)) usoPorUsuario.delete(chave);
    }
  }
  return recentes.length > limitePorMinuto;
}
