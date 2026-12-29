// "Errei ..." com uma questão na tela: nada é gravado antes do clique.
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useErrors } from '@/contexts/ErrorContext';
import { assuntoDaNota, marcadorFalado } from '@/lib/notas/marcadores';
import { reconhecer, type Assunto } from '@/lib/notas/reconhecerAssuntos';
import { textoDoErro, type QuestaoNaTela } from '@/services/assistente/questaoNaTela';
import { gravarRef } from '@/services/integracoes/refsRepositorio';
import { salvarAnotacao } from '@/services/notas/anotarPorVoz';
import { observarDicionario } from '@/services/notas/dicionarioDeAssuntos';
import type { StudyNote } from '@/services/notas/tipos';

interface Props {
  userId: string;
  frase: string;
  questao: QuestaoNaTela;
  onDescartar: () => void;
}

export function ConfirmacaoErroQuestao({ userId, frase, questao, onDescartar }: Props) {
  const { addError } = useErrors();
  const [texto, setTexto] = useState(() => textoDoErro(frase.charAt(0).toUpperCase() + frase.slice(1), questao));
  const [dicionario, setDicionario] = useState<Assunto[]>([]);
  const [noCaderno, setNoCaderno] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState('');
  const [erro, setErro] = useState('');

  useEffect(() => {
    let vivo = true;
    let parar: (() => void) | undefined;
    observarDicionario(userId, (d) => vivo && setDicionario(d))
      .then((p) => (vivo ? (parar = p) : p()))
      .catch(() => {});
    return () => {
      vivo = false;
      parar?.();
    };
  }, [userId]);

  const vinculos = reconhecer(texto, dicionario, null, []).filter((v) => !v.sugestao);
  const nomes = vinculos.flatMap((v) => dicionario.find((a) => a.tipo === v.tipo && a.id === v.alvo_id)?.nome ?? []);

  const salvar = async () => {
    setOcupado(true);
    setErro('');
    let nota: { id: string; texto: string };
    try {
      nota = await salvarAnotacao(userId, texto, 'digitado', async () => null,
        marcadorFalado(texto) === 'errei' ? [] : ['errei']);
    } catch {
      setOcupado(false);
      return setErro('Não foi possível salvar. Copie o texto antes de fechar.');
    }
    // A anotação já está salva: uma falha daqui em diante não pode criar outra
    const falhas: string[] = [];
    await gravarRef(userId, nota, { tipo: 'questao', id: questao.id }, 'aceita', 'manual')
      .catch(() => falhas.push('a ligação com a questão'));
    if (noCaderno) {
      const assunto = assuntoDaNota({ vinculos } as StudyNote, dicionario);
      try {
        await addError({
          question: questao.enunciado,
          correctAnswer: questao.respostaCerta,
          comment: frase,
          type: 'Conceito',
          discipline_id: assunto.disciplinaId,
          topic: assunto.topico,
          source: 'Assistente de voz',
        });
      } catch {
        falhas.push('o Caderno de Erros');
      }
    }
    setAviso(falhas.length ? `Anotação salva, mas falhou: ${falhas.join(' e ')}.` : 'Anotação salva.');
  };

  if (aviso) return <p role="status" className="text-sm text-foreground">{aviso}</p>;

  return (
    <div className="space-y-2 text-sm text-foreground">
      <p className="font-semibold">Salvar este erro?</p>
      <textarea aria-label="Anotação" rows={9} value={texto} onChange={(e) => setTexto(e.target.value)}
        className="w-full rounded-md border border-border bg-background p-2 text-sm text-foreground" />
      <p className="text-xs text-muted-foreground">
        {nomes.length ? `Assunto reconhecido: ${nomes.join(', ')}.` : 'Nenhum assunto reconhecido: escreva o nome como está em Conteúdos.'}
      </p>
      {questao.respostaCerta && (
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={noCaderno} onChange={(e) => setNoCaderno(e.target.checked)} />
          Salvar também no Caderno de Erros
        </label>
      )}
      {erro && <p role="alert" className="text-destructive">{erro}</p>}
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={ocupado || !texto.trim()} onClick={() => void salvar()}>Salvar</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onDescartar}>Descartar</Button>
      </div>
    </div>
  );
}
