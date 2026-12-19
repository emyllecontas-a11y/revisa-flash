// src/lib/mesclarAtalhosMesa.ts
//
// Regra para juntar os atalhos da mesa deste aparelho com os do Supabase.
// Função pura: sem internet, fácil de testar.
//
// Vale a alteração MAIS RECENTE (a data é a da última vez que a pessoa mudou os atalhos).
// "Nunca alterado" (sem data) perde para qualquer valor que já esteja no Supabase.

import type { AtalhosComData } from '@/lib/atalhosMesa';
import { tempoDe } from '@/lib/mesclarQuestoes';

export type AcaoAtalhos =
  | { acao: 'nada' }
  | { acao: 'aplicar'; atalhos: AtalhosComData } // o Supabase venceu: guardar neste aparelho
  | { acao: 'enviar'; atalhos: AtalhosComData }; // este aparelho venceu: subir para o Supabase

export function mesclarAtalhos(local: AtalhosComData, remoto: AtalhosComData | null): AcaoAtalhos {
  const tLocal = tempoDe(local.em);
  if (!remoto) return tLocal > 0 ? { acao: 'enviar', atalhos: local } : { acao: 'nada' };

  const tRemoto = tempoDe(remoto.em);
  if (tRemoto > tLocal) return { acao: 'aplicar', atalhos: remoto };
  if (tLocal > tRemoto) return { acao: 'enviar', atalhos: local };
  return { acao: 'nada' };
}
