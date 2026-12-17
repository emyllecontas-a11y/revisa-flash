// src/lib/mesclarQuestoes.ts
//
// Regras para juntar o que está neste aparelho com o que está no Supabase
// (favoritas e tamanho da letra das questões). Funções puras: sem internet, fáceis de testar.
//
// Regra geral: para cada item vale o registro MAIS RECENTE (empate: o Supabase).
// Favorita removida não some: vira "removida" com data, assim a remoção também sincroniza.

export interface QuestaoFavorita {
  /** Chave única, ex.: "banco:123", "lista:abc", "simulado:xyz", "caderno:xyz". */
  id: string;
  /** Começo do enunciado, só para reconhecer a questão na lista. */
  resumo: string;
  area?: string | null;
  instituicao?: string | null;
  ano?: string | number | null;
  /** Quando foi favoritada (ISO). Define a ordem da lista. */
  em: string;
  /** Última alteração (favoritou, desfavoritou, ...). Decide quem vence na mescla. */
  atualizadoEm: string;
  /** Desfavoritada (fica guardada só para a remoção sincronizar). */
  removida?: boolean;
}

export interface PreferenciaEscala {
  valor: number;
  /** Última alteração (ISO). Vazio = dado antigo, sem data. */
  em: string;
}

export interface ResultadoMesclaFavoritas {
  /** Lista final (inclui removidas). */
  final: QuestaoFavorita[];
  /** Itens em que o Supabase venceu: precisam ser aplicados neste aparelho. */
  aplicarLocal: QuestaoFavorita[];
  /** Itens em que este aparelho venceu (ou que só existem nele): precisam subir. */
  enviar: QuestaoFavorita[];
}

export function tempoDe(iso: string | null | undefined): number {
  const t = Date.parse(iso || '');
  return Number.isNaN(t) ? 0 : t;
}

function mesmoConteudo(a: QuestaoFavorita, b: QuestaoFavorita): boolean {
  return (
    !!a.removida === !!b.removida &&
    a.resumo === b.resumo &&
    (a.area ?? null) === (b.area ?? null) &&
    (a.instituicao ?? null) === (b.instituicao ?? null) &&
    String(a.ano ?? '') === String(b.ano ?? '') &&
    a.em === b.em
  );
}

export function mesclarFavoritas(
  local: QuestaoFavorita[],
  remoto: QuestaoFavorita[],
): ResultadoMesclaFavoritas {
  const mapaLocal = new Map(local.map((f) => [f.id, f]));
  const mapaRemoto = new Map(remoto.map((f) => [f.id, f]));
  const ids = new Set<string>([...mapaLocal.keys(), ...mapaRemoto.keys()]);

  const final: QuestaoFavorita[] = [];
  const aplicarLocal: QuestaoFavorita[] = [];
  const enviar: QuestaoFavorita[] = [];

  ids.forEach((id) => {
    const l = mapaLocal.get(id);
    const r = mapaRemoto.get(id);

    if (r && !l) {
      final.push(r);
      aplicarLocal.push(r);
      return;
    }
    if (l && !r) {
      // Removida que nunca chegou ao Supabase não precisa subir
      if (l.removida) {
        final.push(l);
        return;
      }
      final.push(l);
      enviar.push(l);
      return;
    }
    if (l && r) {
      if (tempoDe(l.atualizadoEm) > tempoDe(r.atualizadoEm)) {
        final.push(l);
        enviar.push(l);
      } else {
        final.push(r);
        if (!mesmoConteudo(l, r) || l.atualizadoEm !== r.atualizadoEm) aplicarLocal.push(r);
      }
    }
  });

  return { final, aplicarLocal, enviar };
}

export type AcaoEscala = 'nada' | 'aplicar' | 'enviar';

export interface ResultadoMesclaEscala {
  escala: PreferenciaEscala;
  acao: AcaoEscala;
}

export function mesclarEscala(
  local: PreferenciaEscala,
  remoto: PreferenciaEscala | null,
  padrao: number,
  agora: string,
): ResultadoMesclaEscala {
  if (!remoto) {
    // Nada no Supabase: só sobe se a pessoa já mexeu no tamanho
    if (local.em || Math.abs(local.valor - padrao) > 0.001) {
      return { escala: { valor: local.valor, em: local.em || agora }, acao: 'enviar' };
    }
    return { escala: local, acao: 'nada' };
  }

  if (tempoDe(local.em) > tempoDe(remoto.em)) {
    const igual = Math.abs(local.valor - remoto.valor) < 0.001 && local.em === remoto.em;
    return { escala: local, acao: igual ? 'nada' : 'enviar' };
  }

  const igual = Math.abs(local.valor - remoto.valor) < 0.001 && local.em === remoto.em;
  return { escala: remoto, acao: igual ? 'nada' : 'aplicar' };
}
