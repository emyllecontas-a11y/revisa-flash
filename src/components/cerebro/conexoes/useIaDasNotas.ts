// Estado da IA no servidor + aceite desta usuária neste computador.
import { useEffect, useState } from 'react';
import { estadoDaIa, type EstadoDaIa } from '@/services/ia/sugestao';
import { EVENTO_ACEITE, lerAceite, listaAumentou } from '@/services/zettel/consentimento';

export function useIaDasNotas(userId: string) {
  const [servidor, setServidor] = useState<EstadoDaIa | null>(null);
  const [aceitos, setAceitos] = useState<string[]>(() => lerAceite(userId));

  useEffect(() => {
    let vivo = true;
    void estadoDaIa().then((e) => vivo && setServidor(e));
    const reler = () => setAceitos(lerAceite(userId));
    reler();
    window.addEventListener(EVENTO_ACEITE, reler);
    window.addEventListener('storage', reler);
    return () => {
      vivo = false;
      window.removeEventListener(EVENTO_ACEITE, reler);
      window.removeEventListener('storage', reler);
    };
  }, [userId]);

  const ligada = !!servidor?.ativo && aceitos.length > 0 && !listaAumentou(servidor.provedores, aceitos);
  return { servidor, aceitos, ligada };
}
