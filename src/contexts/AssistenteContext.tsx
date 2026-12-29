import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useAppUser } from '@/contexts/UserContext';
import { useRecursosDesktop } from '@/hooks/useRecursosDesktop';
import { AssistenteConectado } from '@/components/assistente/AssistenteConectado';
import { assistenteDisponivel, ehAtalhoDoMicrofone } from '@/lib/assistente/atalhos';

const Contexto = createContext({
  disponivel: false,
  aberto: false,
  alternar: () => {},
  /** Esconde o assistente até chamar a função devolvida. */
  bloquear: (): (() => void) => () => {},
});
export const useAssistente = () => useContext(Contexto);

/** Enquanto `ativo`, não há botão, painel nem atalho do assistente (ex.: prova em andamento). */
export function useSemAssistente(ativo: boolean) {
  const { bloquear } = useAssistente();
  useEffect(() => (ativo ? bloquear() : undefined), [ativo, bloquear]);
}

export function AssistenteProvider({ children }: { children: ReactNode }) {
  const { user } = useAppUser();
  const desktop = useRecursosDesktop();
  const [aberto, setAberto] = useState(false);
  const [bloqueios, setBloqueios] = useState(0);
  // Cada Alt+M soma 1; o painel liga ou desliga o microfone quando o número muda
  const [pedidoMicrofone, setPedidoMicrofone] = useState(0);
  const disponivel = assistenteDisponivel(desktop, user?.id, bloqueios);

  const fechar = useCallback(() => {
    setAberto(false);
    setPedidoMicrofone(0);
  }, []);
  const alternar = useCallback(() => {
    setAberto((a) => !a);
    setPedidoMicrofone(0);
  }, []);
  const bloquear = useCallback(() => {
    setBloqueios((n) => n + 1);
    return () => setBloqueios((n) => n - 1);
  }, []);

  useEffect(() => {
    if (!disponivel) {
      fechar();
      return;
    }
    const tecla = (e: KeyboardEvent) => {
      // Outra tela já usou a tecla (ex.: o modo aula, que tem o próprio microfone)
      if (e.defaultPrevented) return;
      if (e.ctrlKey && e.shiftKey && e.code === 'Space') {
        e.preventDefault();
        alternar();
      } else if (ehAtalhoDoMicrofone(e)) {
        e.preventDefault();
        setAberto(true);
        setPedidoMicrofone((n) => n + 1);
      } else if (e.key === 'Escape') {
        fechar();
      }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [disponivel, alternar, fechar]);

  return (
    <Contexto.Provider value={{ disponivel, aberto, alternar, bloquear }}>
      {children}
      {/* Desmontar ao fechar solta o microfone */}
      {disponivel && aberto && (
        <AssistenteConectado key={user!.id} userId={user!.id} onFechar={fechar} pedidoMicrofone={pedidoMicrofone} />
      )}
    </Contexto.Provider>
  );
}
