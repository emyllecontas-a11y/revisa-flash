// Cartão de confirmação: nada é gravado antes do clique.
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { extrairTituloNota } from '@/lib/notas/zettelkasten';
import { anexarTexto, criarTarefaDePesquisa, marcarDuvida } from '@/services/assistente/acoesRicas';
import { recusar, type PedidoRico } from '@/services/assistente/entenderComContexto';
import { observarNotas } from '@/services/notas/notasRepositorio';
import type { StudyNote } from '@/services/notas/tipos';

interface Props {
  userId: string;
  frase: string;
  pedido: PedidoRico;
  notaAberta: string | null;
  /** Grava o que foi dito como anotação nova, já marcada como dúvida. */
  onNovaDuvida: (texto: string) => Promise<unknown>;
  onDescartar: () => void;
}

const CAMPO = 'w-full rounded-md border border-border bg-background p-2 text-sm text-foreground';

export function ConfirmacaoRica({ userId, frase, pedido, notaAberta, onNovaDuvida, onDescartar }: Props) {
  const { intencao } = pedido;
  const [texto, setTexto] = useState(intencao === 'pesquisar_depois' ? (pedido.conceito ?? frase) : frase);
  const [notas, setNotas] = useState<StudyNote[]>([]);
  const [notaId, setNotaId] = useState(notaAberta ?? '');
  const [feito, setFeito] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [desfazer, setDesfazer] = useState<(() => Promise<void>) | null>(null);

  useEffect(() => {
    let vivo = true;
    let parar: (() => void) | undefined;
    observarNotas(userId, (n) => vivo && setNotas(n))
      .then((p) => (vivo ? (parar = p) : p()))
      .catch(() => vivo && setErro('Não consegui ler suas anotações.'));
    return () => {
      vivo = false;
      parar?.();
    };
  }, [userId]);

  const executar = async (acao: () => Promise<unknown>, mensagem: string) => {
    setOcupado(true);
    setErro('');
    try {
      await acao();
      setFeito(mensagem);
    } catch {
      setErro('Não foi possível salvar. Copie o texto antes de fechar.');
    } finally {
      setOcupado(false);
    }
  };

  if (feito) {
    return (
      <div className="space-y-2 text-sm text-foreground" role="status">
        <p>{feito}</p>
        {desfazer && (
          <Button type="button" size="sm" variant="outline" onClick={() => void desfazer().then(() => { setDesfazer(null); setFeito('Desfeito.'); })}>
            Desfazer
          </Button>
        )}
      </div>
    );
  }

  const recentes = [...notas]
    .filter((n) => !n.conflito_de && n.texto.trim())
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(0, 5);
  const aberta = notas.find((n) => n.id === notaAberta);
  if (aberta && !recentes.includes(aberta)) recentes.unshift(aberta);
  const escolhida = notas.find((n) => n.id === notaId);

  return (
    <div className="space-y-2 text-sm text-foreground">
      <p className="font-semibold">
        {intencao === 'duvida' ? 'Marcar como dúvida?' : intencao === 'anexar_a_nota' ? 'Veja o texto antes de anexar' : 'Criar tarefa de pesquisa?'}
      </p>
      {pedido.justificativa && <p className="text-xs text-muted-foreground">{pedido.justificativa}</p>}

      {intencao !== 'pesquisar_depois' && (
        <select aria-label="Anotação" className={CAMPO} value={notaId} onChange={(e) => setNotaId(e.target.value)}>
          <option value="">{intencao === 'duvida' ? 'Nova anotação com o que eu disse' : 'Escolha a anotação'}</option>
          {recentes.map((n) => <option key={n.id} value={n.id}>{extrairTituloNota(n.texto, n.id)}</option>)}
        </select>
      )}
      {intencao === 'anexar_a_nota' && escolhida && (
        <p className="max-h-24 overflow-y-auto whitespace-pre-wrap text-xs text-muted-foreground">{escolhida.texto}</p>
      )}
      <textarea
        aria-label="Texto"
        className={CAMPO}
        rows={3}
        value={texto}
        readOnly={intencao === 'duvida' && !!notaId}
        onChange={(e) => setTexto(e.target.value)}
      />
      {intencao === 'pesquisar_depois' && (
        <p className="text-xs text-muted-foreground">A tarefa entra na sua lista de atividades do plano, sem data marcada.</p>
      )}
      {erro && <p role="alert" className="text-destructive">{erro}</p>}

      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          disabled={ocupado || !texto.trim() || (intencao === 'anexar_a_nota' && !escolhida)}
          onClick={() => {
            if (intencao === 'anexar_a_nota') {
              void executar(async () => {
                const voltar = await anexarTexto(userId, notaId, texto);
                setDesfazer(() => voltar);
              }, 'Anexado ao final da anotação.');
            } else if (intencao === 'duvida') {
              void executar(() => (notaId ? marcarDuvida(userId, notaId) : onNovaDuvida(texto)), 'Marquei como dúvida.');
            } else {
              void executar(() => criarTarefaDePesquisa(texto), 'Coloquei na sua lista de estudo.');
            }
          }}
        >
          {intencao === 'duvida' ? 'Marcar como dúvida' : intencao === 'anexar_a_nota' ? 'Anexar' : 'Criar tarefa'}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => { recusar(userId, frase); onDescartar(); }}>
          Descartar
        </Button>
      </div>
    </div>
  );
}
