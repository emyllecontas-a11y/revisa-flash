// src/lib/localFixacao.ts
// Lembra em qual disciplina/pasta da aba Fixação a pessoa estava, para voltar
// direto para lá ao sair de uma lista. Vale só enquanto o app está aberto.

const CHAVE = 'revisaflash_fixacao_local';

export interface LocalFixacao { disciplinaId: string; pastaId: string | null }

export function lerLocalFixacao(): LocalFixacao | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(CHAVE) || 'null');
    return v && typeof v.disciplinaId === 'string' ? v : null;
  } catch {
    return null;
  }
}

export function gravarLocalFixacao(local: LocalFixacao | null) {
  try {
    if (local) sessionStorage.setItem(CHAVE, JSON.stringify(local));
    else sessionStorage.removeItem(CHAVE);
  } catch {
    /* sem sessionStorage: só não lembra */
  }
}
