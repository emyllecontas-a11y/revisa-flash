// src/hooks/useSincronizarAtalhosMesa.ts
//
// Liga a sincronização das teclas dos botões da mesa digitalizadora entre aparelhos.
// Usar UMA vez, no AppShell. Sincroniza:
//  - ao entrar no app;
//  - 1,5 s depois de a pessoa mudar as teclas;
//  - quando a internet volta;
//  - quando a aba volta a ficar visível (para pegar o que foi mudado em outro aparelho).
// Sem internet, nada é perdido: o aparelho guarda e a próxima rodada envia.

import { useEffect } from 'react';
import { aoMudarLocalAtalhos, definirUsuarioAtalhos } from '@/lib/atalhosMesa';
import { sincronizarAtalhosMesa } from '@/services/atalhosMesaService';

export function useSincronizarAtalhosMesa(userId: string | null | undefined) {
  useEffect(() => {
    const id = userId ?? null;
    // Carrega os atalhos DESTE usuário (e separa de outras contas do mesmo aparelho)
    definirUsuarioAtalhos(id);
    if (!id) return;

    let timer: ReturnType<typeof setTimeout> | undefined;

    const rodar = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      sincronizarAtalhosMesa(id).catch((e) => console.warn('[atalhos da mesa] sincronização adiada:', e));
    };
    const agendar = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(rodar, 1500);
    };
    const aoFicarVisivel = () => {
      if (document.visibilityState === 'visible') rodar();
    };

    rodar();
    const parar = aoMudarLocalAtalhos(agendar);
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
