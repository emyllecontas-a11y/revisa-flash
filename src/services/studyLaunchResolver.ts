// src/services/studyLaunchResolver.ts
// Funções PURAS para casar os nomes que vêm do calendário (disciplina, tópico)
// com os cadastrados no app. Tudo é comparado de forma normalizada
// (minúsculas, sem acento, espaços colapsados), porque disciplina e tópico
// são ligados por TEXTO, não por ID.

/** Minúsculas, sem acentos, sem pontuação solta, espaços colapsados. */
export function normalizar(txt: string | null | undefined): string {
  return (txt ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function acharPorNome<T extends { name: string }>(
  nome: string | null | undefined,
  lista: T[],
): T | null {
  const alvo = normalizar(nome);
  if (!alvo) return null;

  // 1) igualdade normalizada
  const igual = lista.find(item => normalizar(item.name) === alvo);
  if (igual) return igual;

  // 2) "contém" em qualquer direção — só se houver UMA única candidata (evita chute)
  const candidatas = lista.filter(item => {
    const n = normalizar(item.name);
    return n.length > 0 && (n.includes(alvo) || alvo.includes(n));
  });
  return candidatas.length === 1 ? candidatas[0] : null;
}

export function acharDisciplina<T extends { name: string }>(
  nomeEvento: string | null | undefined,
  disciplinas: T[],
): T | null {
  return acharPorNome(nomeEvento, disciplinas);
}

export function acharTopico<T extends { name: string }>(
  nomeEvento: string | null | undefined,
  topicos: T[],
): T | null {
  return acharPorNome(nomeEvento, topicos);
}
