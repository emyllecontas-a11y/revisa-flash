import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useContextoAtual } from '@/contexts/ContextoEstudoContext';
import type { Assunto } from '@/lib/notas/reconhecerAssuntos';
import { observarDicionario } from '@/services/notas/dicionarioDeAssuntos';
import { localDateStr } from '@/utils/date';
import { AnotacaoRapida } from './AnotacaoRapida';
import { useNotasDoDia } from './useNotasDoDia';

/** Altura ocupada pelo player e pelo cartão de sessão, no canto inferior direito. */
function useEspacoInferior() {
  const [espaco, setEspaco] = useState(0);
  useEffect(() => {
    const medir = () => {
      const topos = [...document.querySelectorAll('[data-rf-flutuante]')].map((e) => e.getBoundingClientRect().top);
      const ocupado = topos.length ? window.innerHeight - Math.min(...topos) + 8 : 0;
      // A gaveta nunca fica menor que 280 px
      setEspaco(Math.max(0, Math.min(ocupado, window.innerHeight - 68 - 280)));
    };
    medir();
    const id = setInterval(medir, 500);
    return () => clearInterval(id);
  }, []);
  return espaco;
}

function useRotuloDoContexto(userId: string) {
  const [dicionario, setDicionario] = useState<Assunto[]>([]);
  const { imediato } = useContextoAtual(userId);
  useEffect(() => {
    let parar = () => {};
    let vivo = true;
    observarDicionario(userId, (d) => vivo && setDicionario(d))
      .then((fn) => (vivo ? (parar = fn) : fn()))
      .catch(() => {});
    return () => {
      vivo = false;
      parar();
    };
  }, [userId]);
  const alvo = imediato(dicionario)?.alvo;
  return dicionario.find((a) => a.tipo === alvo?.tipo && a.id === alvo?.id)?.nome;
}

export function AnotacaoRapidaConectada({ userId, onFechar }: { userId: string; onFechar: () => void }) {
  const navigate = useNavigate();
  const falhou = useCallback(() => {
    toast.error('Não foi possível salvar. Copie o texto antes de fechar.');
  }, []);
  const [dia] = useState(() => localDateStr());
  const notas = useNotasDoDia(userId, dia, falhou, (id) => notas.avisarExclusao(id));
  const contexto = useRotuloDoContexto(userId);
  const espaco = useEspacoInferior();

  return (
    <>
    <AnotacaoRapida
      aberta
      onFechar={onFechar}
      contexto={contexto}
      sincronizacao={notas.sincronizacao}
      carregando={notas.carregando}
      erro={notas.erroDeCarga ?? undefined}
      espacoInferior={espaco}
      onNovoBloco={() => void notas.criar()}
      onAbrirDiario={() => {
        onFechar();
        navigate('/cerebro');
      }}
    >
      {notas.blocos()}
    </AnotacaoRapida>
    {notas.dialogo}
    </>
  );
}
