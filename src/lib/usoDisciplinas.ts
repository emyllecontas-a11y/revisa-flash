// src/lib/usoDisciplinas.ts
// Guarda NESTE APARELHO quantas vezes cada fichário foi aberto, para mostrar os mais usados em cima.
// Cada abertura vale 1 ponto e vai perdendo peso (metade a cada 14 dias): assim a ordem
// acompanha o que você está estudando agora.

type Uso = Record<string, { pontos: number; em: number }>;

const MEIA_VIDA_MS = 14 * 24 * 60 * 60 * 1000;
const chave = (userId: string) => `revisaflash_uso_disciplinas_${userId}`;
const pesoAtual = (u: { pontos: number; em: number }) => u.pontos * Math.pow(0.5, (Date.now() - u.em) / MEIA_VIDA_MS);

function ler(userId: string): Uso {
  try {
    return JSON.parse(localStorage.getItem(chave(userId)) || "{}") || {};
  } catch {
    return {};
  }
}

export function registrarAbertura(userId: string, disciplinaId: string) {
  const uso = ler(userId);
  const anterior = uso[disciplinaId];
  uso[disciplinaId] = { pontos: (anterior ? pesoAtual(anterior) : 0) + 1, em: Date.now() };
  try {
    localStorage.setItem(chave(userId), JSON.stringify(uso));
  } catch { /* sem espaço: só não reordena */ }
}

/** Mais usadas primeiro; as nunca abertas continuam na ordem em que já estavam. */
export function ordenarPorUso<T extends { id: string }>(lista: T[], userId: string): T[] {
  const uso = ler(userId);
  const peso = (id: string) => (uso[id] ? pesoAtual(uso[id]) : 0);
  return [...lista].sort((a, b) => peso(b.id) - peso(a.id));
}
