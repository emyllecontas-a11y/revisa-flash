// Voz processada no próprio computador (Chrome 139+). Sem a API, nada aparece.
import { useEffect, useState } from 'react';

const CHAVE = 'rf_assistente_voz_offline';
const OPCOES = { langs: ['pt-BR'], processLocally: true };

type Api = {
  available?: (o: typeof OPCOES) => Promise<string>;
  install?: (o: typeof OPCOES) => Promise<boolean>;
};
export type SituacaoVozOffline = 'oculta' | 'baixar' | 'baixando' | 'desligada' | 'ligada';

const api = (): Api | undefined => (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;

function preferida(): boolean {
  try {
    return localStorage.getItem(CHAVE) === '1';
  } catch {
    return false;
  }
}

export function useVozOffline() {
  const [pacote, setPacote] = useState('unavailable');
  const [quer, setQuer] = useState(preferida);

  useEffect(() => {
    let vivo = true;
    api()?.available?.(OPCOES).then((s) => vivo && setPacote(s)).catch(() => {});
    return () => {
      vivo = false;
    };
  }, []);

  const guardar = (valor: boolean) => {
    setQuer(valor);
    try {
      localStorage.setItem(CHAVE, valor ? '1' : '0');
    } catch {
      // vale só até fechar
    }
  };

  const situacao: SituacaoVozOffline =
    pacote === 'available' ? (quer ? 'ligada' : 'desligada')
    : pacote === 'downloading' ? 'baixando'
    : pacote === 'downloadable' && api()?.install ? 'baixar'
    : 'oculta';

  /** Precisa ser chamado por um clique. */
  const acionar = async () => {
    if (pacote === 'available') return guardar(!quer);
    if (situacao !== 'baixar') return;
    setPacote('downloading');
    try {
      const ok = await api()!.install!(OPCOES);
      setPacote(ok ? 'available' : 'downloadable');
      if (ok) guardar(true);
    } catch {
      setPacote('downloadable');
    }
  };

  return { situacao, ligada: situacao === 'ligada', acionar };
}
