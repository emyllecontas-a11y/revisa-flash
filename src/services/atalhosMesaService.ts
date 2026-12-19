// src/services/atalhosMesaService.ts
//
// Sincroniza com o Supabase as teclas dos botões da mesa digitalizadora
// (tabela questao_atalhos_mesa: 1 linha por usuário).
//
// Mesmo jeito das outras preferências das questões:
//  - O aparelho grava na hora (rápido e funciona offline).
//  - A cada rodada: baixa o que está no Supabase, compara a data da última alteração
//    (regras em lib/mesclarAtalhosMesa.ts) e aplica aqui ou envia para lá, o que for mais recente.

import { getSupabaseWithToken } from '@/lib/supabaseClient';
import {
  aplicarAtalhosSincronizados,
  lerAtalhosCompleto,
  lerUsuarioAtalhos,
  limparAtalhos,
  type AtalhosComData,
} from '@/lib/atalhosMesa';
import { mesclarAtalhos } from '@/lib/mesclarAtalhosMesa';

const TABELA = 'questao_atalhos_mesa';

export async function buscarAtalhosRemotos(userId: string): Promise<AtalhosComData | null> {
  const supabase = await getSupabaseWithToken();
  const { data, error } = await supabase
    .from(TABELA)
    .select('botao1, botao2, janela_ms, updated_at')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    valor: limparAtalhos({ botao1: data.botao1, botao2: data.botao2, janelaMs: data.janela_ms }),
    em: data.updated_at || '',
  };
}

export async function enviarAtalhos(userId: string, p: AtalhosComData): Promise<void> {
  const supabase = await getSupabaseWithToken();
  const { error } = await supabase.from(TABELA).upsert(
    {
      user_id: userId,
      botao1: p.valor.botao1,
      botao2: p.valor.botao2,
      janela_ms: p.valor.janelaMs,
      updated_at: p.em || new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  if (error) throw error;
}

async function umaRodada(userId: string): Promise<void> {
  const remoto = await buscarAtalhosRemotos(userId);

  // Se a pessoa saiu ou trocou de conta durante a busca, descarta (não mistura contas)
  if (lerUsuarioAtalhos() !== userId) return;

  const decisao = mesclarAtalhos(lerAtalhosCompleto(), remoto);
  if (decisao.acao === 'aplicar') aplicarAtalhosSincronizados(decisao.atalhos);
  else if (decisao.acao === 'enviar') await enviarAtalhos(userId, decisao.atalhos);
}

let emAndamento: Promise<void> | null = null;
let pendente = false;

/**
 * Uma rodada de sincronização. Se já houver uma rodando, pede para rodar de novo ao terminar
 * (assim nenhuma alteração feita no meio do caminho fica para trás).
 */
export function sincronizarAtalhosMesa(userId: string): Promise<void> {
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
