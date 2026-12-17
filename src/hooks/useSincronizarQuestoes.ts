// src/hooks/useSincronizarQuestoes.ts
//
// Liga a sincronização das favoritas e do tamanho da letra das questões.
// Usar UMA vez, no AppShell. Sincroniza:
//  - ao entrar no app;
//  - 1,5 s depois de a pessoa favoritar / mudar o tamanho da letra;
//  - quando a internet volta;
//  - quando a aba volta a ficar visível (para pegar o que foi mudado em outro aparelho).
// Sem internet, nada é perdido: o aparelho guarda e a próxima rodada envia.

import { useEffect } from 'react';
import { aoMudarLocalQuestoes, definirUsuarioQuestoes } from '@/lib/preferenciasQuestao';
import { sincronizarQuestoes } from '@/services/questaoPreferenciasService';

export function useSincronizarQuestoes(userId: string | null | undefined) {
  useEffect(() => {
    const id = userId ?? null;
    // Carrega as preferências DESTE usuário (e separa de outras contas do mesmo aparelho)
    definirUsuarioQuestoes(id);
    if (!id) return;

    let timer: ReturnType<typeof setTimeout> | undefined;

    const rodar = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      sincronizarQuestoes(id).catch((e) => console.warn('[questões] sincronização adiada:', e));
    };
    const agendar = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(rodar, 1500);
    };
    const aoFicarVisivel = () => {
      if (document.visibilityState === 'visible') rodar();
    };

    rodar();
    const parar = aoMudarLocalQuestoes(agendar);
    window.addEventListener('online', rodar);
    document.addEventListener('visibilitychange', aoFicarVisivel);

    return () => {
      if (timer) clearTimeout(timer);
      parar();
      window.removeEventListener('online', rodar);
      document.removeEventListener('visibilitychange', aoFicarVisivel);
    };
  }, [userId]);
}
