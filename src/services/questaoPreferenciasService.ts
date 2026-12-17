// src/services/questaoPreferenciasService.ts
//
// Sincroniza com o Supabase as preferências da tela de questões:
//   - tabela questao_favorita   (1 linha por usuário + questão favoritada)
//   - tabela questao_preferencia (1 linha por usuário: tamanho da letra)
//
// Como funciona (mesmo jeito das aulas, em aulaEstadoService.ts):
//  - O aparelho grava na hora (rápido e funciona offline).
//  - A cada rodada: baixa o que está no Supabase, junta com o aparelho (vale o mais recente,
//    regras em lib/mesclarQuestoes.ts), aplica no aparelho o que veio de lá e envia o que só existe aqui.
//  - Desfavoritar vira "removida = true" no Supabase, assim a remoção chega aos outros aparelhos.

import { getSupabaseWithToken } from '@/lib/supabaseClient';
import {
  mesclarEscala,
  mesclarFavoritas,
  type PreferenciaEscala,
  type QuestaoFavorita,
} from '@/lib/mesclarQuestoes';
import {
  ESCALA_PADRAO,
  aplicarEscalaSincronizada,
  aplicarFavoritasSincronizadas,
  lerEscalaCompleta,
  lerTodasFavoritas,
  lerUsuarioQuestoes,
} from '@/lib/preferenciasQuestao';

const TABELA_FAVORITAS = 'questao_favorita';
const TABELA_PREFERENCIA = 'questao_preferencia';
const TAMANHO_PAGINA = 1000;
const TAMANHO_LOTE_ENVIO = 200;
const MAX_PAGINAS = 50; // segurança contra loop infinito

interface LinhaFavorita {
  user_id: string;
  item_id: string;
  resumo: string;
  area: string | null;
  instituicao: string | null;
  ano: string | null;
  removida: boolean;
  created_at: string;
  updated_at: string;
}

/** Baixa todas as favoritas (inclusive as removidas) deste usuário. */
export async function buscarFavoritasRemotas(userId: string): Promise<QuestaoFavorita[]> {
  const supabase = await getSupabaseWithToken();
  const saida: QuestaoFavorita[] = [];
  let lidas = 0;

  for (let pagina = 0; pagina < MAX_PAGINAS; pagina++) {
    const { data, error } = await supabase
      .from(TABELA_FAVORITAS)
      .select('item_id, resumo, area, instituicao, ano, removida, created_at, updated_at')
      .eq('user_id', userId)
      .order('item_id', { ascending: true })
      .range(lidas, lidas + TAMANHO_PAGINA - 1);

    if (error) throw error;
    if (!data || data.length === 0) break;

    for (const l of data as Array<Omit<LinhaFavorita, 'user_id'>>) {
      saida.push({
        id: l.item_id,
        resumo: l.resumo ?? '',
        area: l.area,
        instituicao: l.instituicao,
        ano: l.ano,
        removida: !!l.removida,
        em: l.created_at,
        atualizadoEm: l.updated_at,
      });
    }
    lidas += data.length;
    if (data.length < TAMANHO_PAGINA) break;
  }
  return saida;
}

/** Envia (cria ou atualiza) as favoritas informadas. */
export async function enviarFavoritas(userId: string, itens: QuestaoFavorita[]): Promise<void> {
  if (itens.length === 0) return;
  const supabase = await getSupabaseWithToken();

  for (let i = 0; i < itens.length; i += TAMANHO_LOTE_ENVIO) {
    const lote = itens.slice(i, i + TAMANHO_LOTE_ENVIO).map((f): LinhaFavorita => ({
      user_id: userId,
      item_id: f.id,
      resumo: f.resumo ?? '',
      area: f.area ?? null,
      instituicao: f.instituicao ?? null,
      ano: f.ano === null || f.ano === undefined || f.ano === '' ? null : String(f.ano),
      removida: !!f.removida,
      created_at: f.em,
      updated_at: f.atualizadoEm,
    }));

    const { error } = await supabase.from(TABELA_FAVORITAS).upsert(lote, { onConflict: 'user_id,item_id' });
    if (error) throw error;
  }
}

export async function buscarEscalaRemota(userId: string): Promise<PreferenciaEscala | null> {
  const supabase = await getSupabaseWithToken();
  const { data, error } = await supabase
    .from(TABELA_PREFERENCIA)
    .select('escala_fonte, updated_at')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { valor: Number(data.escala_fonte) || ESCALA_PADRAO, em: data.updated_at || '' };
}

export async function enviarEscala(userId: string, p: PreferenciaEscala): Promise<void> {
  const supabase = await getSupabaseWithToken();
  const { error } = await supabase
    .from(TABELA_PREFERENCIA)
    .upsert(
      { user_id: userId, escala_fonte: p.valor, updated_at: p.em || new Date().toISOString() },
      { onConflict: 'user_id' },
    );
  if (error) throw error;
}

async function umaRodada(userId: string): Promise<void> {
  const [favoritasRemotas, escalaRemota] = await Promise.all([
    buscarFavoritasRemotas(userId),
    buscarEscalaRemota(userId),
  ]);

  // Se a pessoa saiu ou trocou de conta durante a busca, descarta (não mistura contas)
  if (lerUsuarioQuestoes() !== userId) return;

  const agora = new Date().toISOString();

  const fav = mesclarFavoritas(lerTodasFavoritas(), favoritasRemotas);
  aplicarFavoritasSincronizadas(fav.aplicarLocal);

  const esc = mesclarEscala(lerEscalaCompleta(), escalaRemota, ESCALA_PADRAO, agora);
  if (esc.acao === 'aplicar') aplicarEscalaSincronizada(esc.escala);

  await enviarFavoritas(userId, fav.enviar);
  if (esc.acao === 'enviar') {
    await enviarEscala(userId, esc.escala);
    aplicarEscalaSincronizada(esc.escala); // guarda a data que foi enviada
  }
}

let emAndamento: Promise<void> | null = null;
let pendente = false;

/**
 * Uma rodada de sincronização. Se já houver uma rodando, pede para rodar de novo ao terminar
 * (assim nenhuma alteração feita no meio do caminho fica para trás).
 */
export function sincronizarQuestoes(userId: string): Promise<void> {
  if (emAndamento) {
    pendente = true;
    return emAndamento;
  }
  emAndamento = (async () => {
    do {
      pendente = false;
      await umaRodada(userId);
    } while (pendente);
  })().finally(() => {
    emAndamento = null;
  });
  return emAndamento;
}
