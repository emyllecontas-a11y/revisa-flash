// Motivo do erro: o Caderno de Erros só recebe depois do clique.
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useErrors, type ErrorType } from '@/contexts/ErrorContext';
import { assuntoDaNota } from '@/lib/notas/marcadores';
import { reconhecer, type Assunto } from '@/lib/notas/reconhecerAssuntos';
import { observarDicionario } from '@/services/notas/dicionarioDeAssuntos';
import type { StudyNote } from '@/services/notas/tipos';

interface Props {
  userId: string;
  frase: string;
  conceito: string | null;
  onDescartar: () => void;
}

const CAMPO = 'w-full rounded-md border border-border bg-background p-2 text-sm text-foreground';
const TIPOS: ErrorType[] = ['Conceito', 'Interpretação', 'Memória', 'Atenção'];

export function ConfirmacaoErro({ userId, frase, conceito, onDescartar }: Props) {
  const { addError } = useErrors();
  const [pergunta, setPergunta] = useState(conceito ?? '');
  const [resposta, setResposta] = useState('');
  const [motivo, setMotivo] = useState(frase);
  const [tipo, setTipo] = useState<ErrorType>('Conceito');
  const [dicionario, setDicionario] = useState<Assunto[]>([]);
  const [escolha, setEscolha] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [feito, setFeito] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let vivo = true;
    let parar: (() => void) | undefined;
    observarDicionario(userId, (d) => vivo && setDicionario(d))
      .then((p) => (vivo ? (parar = p) : p()))
      .catch(() => {
        // sem catálogo: o erro pode ser salvo sem disciplina
      });
    return () => {
      vivo = false;
      parar?.();
    };
  }, [userId]);

  // Sugere a disciplina citada na frase; a escolha dela prevalece
  const vinculos = reconhecer(frase, dicionario, null, []).filter((v) => !v.sugestao);
  const sugerido = assuntoDaNota({ vinculos } as StudyNote, dicionario);
  const disciplinaId = escolha ?? sugerido.disciplinaId ?? '';

  const salvar = async () => {
    setOcupado(true);
    setErro('');
    try {
      await addError({
        question: pergunta.trim(),
        correctAnswer: resposta.trim(),
        comment: motivo.trim() || undefined,
        type: tipo,
        discipline_id: disciplinaId || undefined,
        topic: disciplinaId === sugerido.disciplinaId ? sugerido.topico : undefined,
        source: 'Assistente de voz',
      });
      setFeito(true);
    } catch {
      setErro('Não foi possível salvar. Copie o texto antes de fechar.');
    } finally {
      setOcupado(false);
    }
  };

  if (feito) {
    return (
      <p className="text-sm text-foreground" role="status">
        Salvei no Caderno de Erros.
      </p>
    );
  }

  return (
    <div className="space-y-2 text-sm text-foreground">
      <p className="font-semibold">Registrar no Caderno de Erros?</p>
      <label className="block space-y-1">
        <span>Pergunta ou assunto</span>
        <textarea className={CAMPO} rows={2} value={pergunta} onChange={(e) => setPergunta(e.target.value)} />
      </label>
      <label className="block space-y-1">
        <span>Resposta correta</span>
        <textarea className={CAMPO} rows={2} value={resposta} onChange={(e) => setResposta(e.target.value)} />
      </label>
      <label className="block space-y-1">
        <span>Por que errei</span>
        <textarea className={CAMPO} rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </label>
      <select aria-label="Disciplina" className={CAMPO} value={disciplinaId} onChange={(e) => setEscolha(e.target.value)}>
        <option value="">Sem disciplina</option>
        {dicionario.filter((a) => a.tipo === 'disciplina').map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
      </select>
      <select aria-label="Tipo de erro" className={CAMPO} value={tipo} onChange={(e) => setTipo(e.target.value as ErrorType)}>
        {TIPOS.map((t) => <option key={t} value={t}>{t}</option>)}
      </select>
      {(!pergunta.trim() || !resposta.trim()) && (
        <p className="text-xs text-muted-foreground">Preencha a pergunta e a resposta correta para salvar.</p>
      )}
      {erro && <p role="alert" className="text-destructive">{erro}</p>}
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={ocupado || !pergunta.trim() || !resposta.trim()} onClick={() => void salvar()}>
          Salvar erro
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onDescartar}>
          Descartar
        </Button>
      </div>
    </div>
  );
}
