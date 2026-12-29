// Cartão do assistente dentro do Modo aula. Reaproveita as confirmações do assistente geral.
import { ConfirmacaoErro } from '@/components/assistente/ConfirmacaoErro';
import { ConfirmacaoLigacao } from '@/components/assistente/ConfirmacaoLigacao';
import { ConfirmacaoNota } from '@/components/assistente/ConfirmacaoNota';
import { ConfirmacaoRica } from '@/components/assistente/ConfirmacaoRica';
import { Button } from '@/components/ui/button';
import { recusar, type PedidoRico } from '@/services/assistente/entenderComContexto';

export interface CartaoDaAula {
  n: number;
  frase: string;
  pedido: PedidoRico;
  /** Anotação da aula feita antes do pedido (o "isso" da frase). */
  notaAnterior: string | null;
}

interface Props {
  userId: string;
  cartao: CartaoDaAula;
  onNovaNota: (texto: string, marcadores?: string[]) => Promise<{ id: string }>;
  onSalvarFrase: () => void;
  onFechar: () => void;
}

export function CartaoAssistenteAula({ userId, cartao, onNovaNota, onSalvarFrase, onFechar }: Props) {
  const { frase, pedido, notaAnterior } = cartao;
  const { intencao } = pedido;
  const descartar = () => {
    recusar(userId, frase);
    onFechar();
  };

  return (
    // role="dialog": a tecla Espaço dentro do cartão não liga nem desliga o microfone
    <div
      role="dialog"
      aria-label="Pedido ao assistente"
      className="space-y-3 rounded-xl border border-primary/40 bg-primary/5 p-3"
      // As teclas não chegam aos atalhos do vídeo
      onKeyDown={(e) => e.stopPropagation()}
    >
      <p className="text-xs text-foreground/65">Você pediu: “{frase}”</p>
      {intencao === 'motivo_erro' ? (
        <ConfirmacaoErro userId={userId} frase={frase} conceito={pedido.conceito} onDescartar={descartar} />
      ) : intencao === 'criar_nota_conceito' || intencao === 'abrir_nota_existente' ? (
        <ConfirmacaoNota
          userId={userId}
          intencao={intencao}
          conceito={pedido.conceito}
          podeAbrir={false}
          semSairDaAula
          onCriar={(texto) => onNovaNota(texto)}
          onAbrir={() => {}}
          onDescartar={descartar}
        />
      ) : intencao === 'ligar_notas' ? (
        <ConfirmacaoLigacao
          userId={userId}
          conceito={pedido.conceito}
          notaAberta={notaAnterior}
          onDescartar={descartar}
        />
      ) : (
        <ConfirmacaoRica
          userId={userId}
          frase={frase}
          pedido={pedido}
          notaAberta={notaAnterior}
          onNovaDuvida={(texto) => onNovaNota(texto, ['duvida'])}
          onDescartar={onFechar}
        />
      )}
      <div className="flex flex-wrap gap-2 border-t border-border pt-2">
        <Button type="button" size="sm" variant="outline" onClick={onSalvarFrase}>
          Era anotação: salvar a frase
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onFechar}>
          Fechar cartão
        </Button>
      </div>
    </div>
  );
}
