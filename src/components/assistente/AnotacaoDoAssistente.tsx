// Liga o cartão visual (Lovable) à anotação gravada: etiquetas, marcadores, editar e desfazer.
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useNotasDoDia } from '@/components/cerebro/useNotasDoDia';
import { pontuarAnotacao, type OrigemAnotacao, type ResultadoDaPontuacao } from '@/services/notas/anotarPorVoz';
import { alterarNota } from '@/services/notas/notasRepositorio';
import { CartaoAnotacaoSalva } from './CartaoAnotacaoSalva';

export interface AnotacaoCriada {
  id: string;
  dia: string;
  texto: string;
  origem: OrigemAnotacao;
}

const falhou = () => {
  toast.error('Não foi possível salvar. Copie o texto antes de fechar.');
};

export function AnotacaoDoAssistente({ userId, anotacao, pontuar }: { userId: string; anotacao: AnotacaoCriada; pontuar: boolean }) {
  const notas = useNotasDoDia(userId, anotacao.dia, useCallback(falhou, []), () => {});
  const nota = notas.lista.find((n) => n.id === anotacao.id);
  const [edicao, setEdicao] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [desfeita, setDesfeita] = useState(false);
  const [pontuacao, setPontuacao] = useState<ResultadoDaPontuacao | 'pontuando'>('nenhum');
  const mexeu = useRef(false); // editou ou desfez: a IA não pode mais trocar o texto
  const pediu = useRef(false);

  useEffect(() => {
    if (!pontuar || pediu.current || mexeu.current) return;
    pediu.current = true;
    setPontuacao('pontuando');
    // Continua mesmo se o painel fechar
    void pontuarAnotacao(userId, anotacao.id, anotacao.texto, () => !mexeu.current).then(setPontuacao);
  }, [pontuar, userId, anotacao.id, anotacao.texto]);

  const texto = nota?.texto ?? anotacao.texto;
  // Sumiu da lista depois de carregada: foi excluída (aqui ou em outra tela)
  const excluida = desfeita || (!notas.carregando && !notas.erroDeCarga && !nota);

  return (
    <div
      onKeyDown={(e) => {
        if (e.key === 'Escape' && edicao !== null) {
          e.preventDefault();
          setEdicao(null);
        }
      }}
    >
      <CartaoAnotacaoSalva
        texto={texto}
        estado={excluida ? 'desfeita' : edicao !== null ? 'editando' : 'salva'}
        pontuacao={pontuacao}
        vinculos={nota && notas.chips(nota)}
        marcadores={nota && notas.marcadores(nota)}
        onEditar={() => {
          mexeu.current = true;
          setPontuacao((p) => (p === 'pontuando' ? 'nenhum' : p));
          setEdicao(texto);
        }}
        onDesfazer={() => {
          mexeu.current = true;
          void alterarNota(userId, anotacao.id, { is_deleted: true }).then(() => setDesfeita(true)).catch(falhou);
        }}
        valorEdicao={edicao ?? texto}
        onMudarEdicao={setEdicao}
        salvando={salvando}
        onCancelar={() => setEdicao(null)}
        onSalvar={async () => {
          const novo = edicao?.trim();
          if (!novo) return;
          setSalvando(true);
          try {
            // Ao mudar o texto, o diário recalcula os assuntos que vieram dele
            await alterarNota(userId, anotacao.id, { texto: novo });
            await notas.reprocessar(anotacao.id);
            setEdicao(null);
          } catch {
            falhou();
          } finally {
            setSalvando(false);
          }
        }}
      />
      {notas.dialogo}
    </div>
  );
}
