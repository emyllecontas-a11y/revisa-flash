// Contexto do estudo para as anotações. Prioridade: tela aberta, sessão, agenda (só sugestão).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useActiveSession } from '@/contexts/ActiveSessionContext';
import { useStudyLaunch } from '@/contexts/StudyLaunchContext';
import { resolverContexto, type Assunto, type ContextoResolvido, type PistasDeContexto } from '@/lib/notas/reconhecerAssuntos';
import { pistasDaAgenda, pistasDaSessao } from '@/lib/notas/pistas';
import { carregarDadosResumo, aulasDoDia } from '@/services/resumoDoDiaService';
import { generateWeekSchedule } from '@/utils/generateWeekSchedule';
import { localDateStr } from '@/utils/date';

interface Valor {
  tela: PistasDeContexto | null;
  registrar: (pistas: PistasDeContexto | null) => void;
}

const Contexto = createContext<Valor>({ tela: null, registrar: () => {} });

export function ContextoEstudoProvider({ children }: { children: ReactNode }) {
  const [tela, registrar] = useState<PistasDeContexto | null>(null);
  const valor = useMemo(() => ({ tela, registrar }), [tela]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

/** A tela de tópico ou de aula diz o que está aberto; ao sair, limpa. */
export function useRegistrarContextoDeTela(pistas: PistasDeContexto | null) {
  const { registrar } = useContext(Contexto);
  const chave = JSON.stringify(pistas);
  useEffect(() => {
    const atual = JSON.parse(chave) as PistasDeContexto | null;
    if (!atual) return;
    registrar(atual);
    return () => registrar(null);
  }, [chave, registrar]);
}

async function agendaDeAgora(userId: string): Promise<PistasDeContexto | null> {
  const agora = new Date();
  const { plano } = await carregarDadosResumo(userId, agora);
  const segunda = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - ((agora.getDay() + 6) % 7));
  const semana = generateWeekSchedule({ ...plano, weekStart: localDateStr(segunda) });
  return pistasDaAgenda(aulasDoDia(semana, localDateStr(agora)), agora.toTimeString().slice(0, 5));
}

/** Contexto a ser gravado numa anotação criada agora. */
export function useContextoAtual(userId: string) {
  const { tela } = useContext(Contexto);
  const { status, discipline, topic } = useActiveSession();
  const { origin } = useStudyLaunch();
  const ref = useRef({ tela, sessao: { status, discipline, topic }, origin });
  ref.current = { tela, sessao: { status, discipline, topic }, origin };

  const imediato = useCallback((dicionario: Assunto[]): ContextoResolvido | null => {
    const { tela, sessao, origin } = ref.current;
    const daSessao = pistasDaSessao(sessao, origin);
    return (tela && resolverContexto(tela, dicionario)) || (daSessao && resolverContexto(daSessao, dicionario)) || null;
  }, []);

  const capturar = useCallback(
    async (dicionario: Assunto[]): Promise<ContextoResolvido | null> => {
      const agora = imediato(dicionario);
      if (agora) return agora;
      try {
        const pistas = await agendaDeAgora(userId);
        const achado = pistas && resolverContexto(pistas, dicionario);
        return achado ? { ...achado, apenasSugestao: true } : null;
      } catch {
        return null; // sem agenda, a anotação nasce sem contexto
      }
    },
    [userId, imediato],
  );

  /** Nomes da disciplina e do tópico em uso, para o assistente. */
  const pistas = useCallback((): PistasDeContexto | null => {
    const { tela, sessao, origin } = ref.current;
    return tela ?? pistasDaSessao(sessao, origin);
  }, []);

  return { capturar, imediato, pistas };
}
