import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useAppUser } from '@/contexts/UserContext';
import { useRecursosDesktop } from '@/hooks/useRecursosDesktop';
import { AssistenteConectado } from '@/components/assistente/AssistenteConectado';

const Contexto = createContext({ disponivel: false, aberto: false, alternar: () => {} });
export const useAssistente = () => useContext(Contexto);

export function AssistenteProvider({ children }: { children: ReactNode }) {
  const { user } = useAppUser();
  const desktop = useRecursosDesktop();
  const [aberto, setAberto] = useState(false);
  const disponivel = desktop && Boolean(user?.id);
  const alternar = useCallback(() => setAberto((a) => !a), []);
  const fechar = useCallback(() => setAberto(false), []);

  useEffect(() => {
    if (!disponivel) {
      setAberto(false);
      return;
    }
    const tecla = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.code === 'Space') {
        e.preventDefault();
        alternar();
      } else if (e.key === 'Escape' && !e.defaultPrevented) {
        fechar();
      }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [disponivel, alternar, fechar]);

  return (
    <Contexto.Provider value={{ disponivel, aberto, alternar }}>
      {children}
      {/* Desmontar ao fechar solta o microfone */}
      {disponivel && aberto && <AssistenteConectado key={user!.id} userId={user!.id} onFechar={fechar} />}
    </Contexto.Provider>
  );
}
