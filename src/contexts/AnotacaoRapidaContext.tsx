// Gaveta de anotação rápida: fica acima das rotas para continuar aberta ao navegar.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useAssistente } from '@/contexts/AssistenteContext';
import { useAppUser } from '@/contexts/UserContext';
import { useRecursosDesktop } from '@/hooks/useRecursosDesktop';
import { AnotacaoRapidaConectada } from '@/components/cerebro/AnotacaoRapidaConectada';

const Contexto = createContext({ disponivel: false, aberta: false, alternar: () => {} });
export const useAnotacaoRapida = () => useContext(Contexto);

export function AnotacaoRapidaProvider({ children }: { children: ReactNode }) {
  const { user } = useAppUser();
  const desktop = useRecursosDesktop();
  const assistente = useAssistente();
  const [aberta, setAberta] = useState(false);
  const disponivel = desktop && Boolean(user?.id);

  // Gaveta e assistente usam o mesmo lugar: abrir um fecha o outro
  useEffect(() => {
    if (assistente.aberto) setAberta(false);
  }, [assistente.aberto]);

  const alternar = useCallback(() => {
    if (!aberta && assistente.aberto) assistente.alternar();
    setAberta(!aberta);
  }, [aberta, assistente]);
  const fechar = useCallback(() => setAberta(false), []);

  return (
    <Contexto.Provider value={{ disponivel, aberta: disponivel && aberta, alternar }}>
      {children}
      {disponivel && aberta && !assistente.aberto && <AnotacaoRapidaConectada key={user!.id} userId={user!.id} onFechar={fechar} />}
    </Contexto.Provider>
  );
}
