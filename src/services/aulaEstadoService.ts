// src/services/aulaEstadoService.ts
//
// Guarda no Supabase (tabela aula_estado) o que antes ficava SÓ no navegador:
//   - "Estudei" (concluída), favorita e o ponto onde você parou no vídeo de cada aula.
//
// Como funciona (resumo):
//  - O navegador continua sendo gravado na hora (rápido e funciona offline), como antes.
//  - Cada mudança também é enviada ao Supabase (com uma pequena espera para juntar várias).
//  - Ao abrir o app (e quando a internet volta), baixamos o que está no Supabase e juntamos com o
//    que há no navegador: para cada aula vale o registro MAIS RECENTE.
//  - Quem já marcou aulas neste navegador não perde nada: o que só existe aqui sobe para o Supabase.

import { getSupabaseWithToken } from "@/lib/supabaseClient";

const TABELA = "aula_estado";
const TAMANHO_PAGINA = 1000;
const TAMANHO_LOTE_ENVIO = 200;
const MAX_PAGINAS = 50; // segurança contra loop infinito

export interface EstadoAula {
  concluida: boolean;
  favorita: boolean;
  /** Segundos em que parou no vídeo. */
  atual: number;
  /** Duração do vídeo em segundos. */
  total: number;
  /** Quando esta aula foi alterada pela última vez (ISO). Vazio = nunca marcada com data (dado antigo). */
  updated_at: string;
}

export interface ResultadoMescla {
  /** Estado final de cada aula (só aulas que têm algo guardado). */
  estados: Record<string, EstadoAula>;
  /** Aulas em que o Supabase venceu: precisam ser aplicadas no navegador. */
  aplicarLocal: string[];
  /** Aulas em que o navegador venceu (ou que só existem nele): precisam ir para o Supabase. */
  enviar: string[];
}

// ============================================================
// FUNÇÕES PURAS (testadas sem internet)
// ============================================================

function tempoDe(iso: string): number {
  const t = Date.parse(iso || "");
  return Number.isNaN(t) ? 0 : t;
}

/** A aula tem alguma coisa que valha a pena guardar? */
export function temConteudo(e: Pick<EstadoAula, "concluida" | "favorita" | "atual" | "total">): boolean {
  return e.concluida || e.favorita || e.total > 0 || e.atual > 0;
}

function mesmoConteudo(a: EstadoAula, b: EstadoAula): boolean {
  return (
    a.concluida === b.concluida &&
    a.favorita === b.favorita &&
    Math.round(a.atual) === Math.round(b.atual) &&
    Math.round(a.total) === Math.round(b.total)
  );
}

/**
 * Monta o estado de cada aula a partir do que o navegador guarda hoje
 * (as 3 listas antigas + as datas das alterações).
 */
export function montarEstadosLocais(
  concluidas: Record<string, boolean>,
  favoritas: Record<string, boolean>,
  tempos: Record<string, { current: number; total: number }>,
  meta: Record<string, string>,
): Record<string, EstadoAula> {
  const ids = new Set<string>([...Object.keys(concluidas), ...Object.keys(favoritas), ...Object.keys(tempos)]);
  const saida: Record<string, EstadoAula> = {};
  ids.forEach((id) => {
    const t = tempos[id];
    saida[id] = {
      concluida: !!concluidas[id],
      favorita: !!favoritas[id],
      atual: t && Number.isFinite(t.current) ? t.current : 0,
      total: t && Number.isFinite(t.total) ? t.total : 0,
      updated_at: meta[id] || "",
    };
  });
  return saida;
}

/**
 * Junta o navegador (local) com o Supabase (remoto). Para cada aula vale o mais recente.
 *  - só no Supabase  → vem para o navegador;
 *  - só no navegador → sobe para o Supabase (se tiver algo marcado);
 *  - nos dois        → o mais recente vence (empate: Supabase).
 * `agora` é a data usada em dados antigos do navegador que nunca tiveram data.
 */
export function mesclarEstados(
  local: Record<string, EstadoAula>,
  remoto: Record<string, EstadoAula>,
  agora: string,
): ResultadoMescla {
  const estados: Record<string, EstadoAula> = {};
  const aplicarLocal: string[] = [];
  const enviar: string[] = [];

  const ids = new Set<string>([...Object.keys(local), ...Object.keys(remoto)]);
  ids.forEach((id) => {
    const l = local[id];
    const r = remoto[id];

    if (r && !l) {
      estados[id] = r;
      aplicarLocal.push(id);
      return;
    }

    if (l && !r) {
      if (!temConteudo(l)) return;
      estados[id] = { ...l, updated_at: l.updated_at || agora };
      enviar.push(id);
      return;
    }

    if (l && r) {
      if (tempoDe(l.updated_at) > tempoDe(r.updated_at)) {
        estados[id] = l;
        if (!mesmoConteudo(l, r)) enviar.push(id);
      } else {
        estados[id] = r;
        if (!mesmoConteudo(l, r) || l.updated_at !== r.updated_at) aplicarLocal.push(id);
      }
    }
  });

  return { estados, aplicarLocal, enviar };
}

// ============================================================
// DATAS DAS ALTERAÇÕES E FILA DE ENVIO (guardadas no navegador)
// ============================================================

const chaveMeta = (userId: string) => `unavox_aulas_estado_meta_${userId}`;
const chaveSujos = (userId: string) => `unavox_aulas_estado_sujos_${userId}`;

export function lerMeta(userId: string): Record<string, string> {
  try {
    const bruto = localStorage.getItem(chaveMeta(userId));
    const lido = bruto ? JSON.parse(bruto) : {};
    return lido && typeof lido === "object" && !Array.isArray(lido) ? lido : {};
  } catch {
    return {};
  }
}

export function gravarMeta(userId: string, meta: Record<string, string>): void {
  try {
    localStorage.setItem(chaveMeta(userId), JSON.stringify(meta));
  } catch {
    /* localStorage indisponível: ignora */
  }
}

/** Aulas alteradas que ainda não foram enviadas ao Supabase. */
export function lerSujos(userId: string): string[] {
  try {
    const bruto = localStorage.getItem(chaveSujos(userId));
    const lido = bruto ? JSON.parse(bruto) : [];
    return Array.isArray(lido) ? lido.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function gravarSujos(userId: string, ids: string[]): void {
  try {
    localStorage.setItem(chaveSujos(userId), JSON.stringify([...new Set(ids)]));
  } catch {
    /* localStorage indisponível: ignora */
  }
}

// ============================================================
// SUPABASE
// ============================================================

interface LinhaAulaEstado {
  user_id: string;
  aula_id: string;
  concluida: boolean;
  favorita: boolean;
  tempo_atual: number;
  tempo_total: number;
  updated_at: string;
}

/** Baixa tudo o que está salvo no Supabase para este usuário. */
export async function buscarEstadosRemotos(userId: string): Promise<Record<string, EstadoAula>> {
  const supabase = await getSupabaseWithToken();
  const saida: Record<string, EstadoAula> = {};
  let lidas = 0;

  for (let pagina = 0; pagina < MAX_PAGINAS; pagina++) {
    const { data, error } = await supabase
      .from(TABELA)
      .select("aula_id, concluida, favorita, tempo_atual, tempo_total, updated_at")
      .eq("user_id", userId)
      .order("aula_id", { ascending: true })
      .range(lidas, lidas + TAMANHO_PAGINA - 1);

    if (error) throw error;
    if (!data || data.length === 0) break;

    for (const linha of data as Array<Omit<LinhaAulaEstado, "user_id">>) {
      saida[linha.aula_id] = {
        concluida: !!linha.concluida,
        favorita: !!linha.favorita,
        atual: Number(linha.tempo_atual) || 0,
        total: Number(linha.tempo_total) || 0,
        updated_at: linha.updated_at || "",
      };
    }
    lidas += data.length;
    if (data.length < TAMANHO_PAGINA) break;
  }

  return saida;
}

/** Envia (cria ou atualiza) o estado das aulas informadas. */
export async function enviarEstados(
  userId: string,
  itens: Array<{ id: string; estado: EstadoAula }>,
): Promise<void> {
  if (itens.length === 0) return;
  const supabase = await getSupabaseWithToken();
  const agora = new Date().toISOString();

  for (let i = 0; i < itens.length; i += TAMANHO_LOTE_ENVIO) {
    const lote = itens.slice(i, i + TAMANHO_LOTE_ENVIO).map(({ id, estado }): LinhaAulaEstado => ({
      user_id: userId,
      aula_id: id,
      concluida: estado.concluida,
      favorita: estado.favorita,
      tempo_atual: estado.atual,
      tempo_total: estado.total,
      updated_at: estado.updated_at || agora,
    }));

    const { error } = await supabase.from(TABELA).upsert(lote, { onConflict: "user_id,aula_id" });
    if (error) throw error;
  }
}
