// Resumo do assunto feito pela IA a partir das anotações. Só ao clicar; nada é gravado.
import { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { separarResposta } from '@/lib/perguntar/contextoDaPergunta';
import { anotacoesParaResumo, PEDIDO_DE_RESUMO } from '@/lib/perguntar/resumoDeRevisao';
import type { StudyNote } from '@/services/notas/tipos';
import { perguntarIa, type CodigoErroPergunta } from '@/services/perguntarIa';

const ERROS: Record<CodigoErroPergunta, string> = {
  nao_configurada: 'A IA está desligada ou não foi configurada.',
  limite_diario: 'O limite gratuito de hoje acabou. Tente amanhã.',
  sem_internet: 'Sem internet. Suas anotações continuam salvas.',
  erro: 'Não foi possível gerar o resumo.',
};

interface Resumo {
  texto: string;
  conhecimentoGeral?: string;
  usadas: { numero: number; texto: string }[];
  fora: number;
}

export function ResumoDaRevisao({ assunto, notas }: { assunto: string; notas: StudyNote[] }) {
  const [resumo, setResumo] = useState<Resumo | null>(null);
  const [erro, setErro] = useState('');
  const [gerando, setGerando] = useState(false);
  const controle = useRef<AbortController | null>(null);

  useEffect(() => () => controle.current?.abort(), []);

  if (!notas.some((n) => n.texto.trim())) return null;

  const gerar = async () => {
    const { escolhidas, foraDoLimite } = anotacoesParaResumo(notas);
    const atual = new AbortController();
    controle.current = atual;
    setGerando(true);
    setErro('');
    const r = await perguntarIa(
      {
        assunto: assunto.slice(0, 300),
        pergunta: PEDIDO_DE_RESUMO,
        anotacoes: escolhidas.map(({ numero, dia, texto }) => ({ numero, dia, texto })),
      },
      atual.signal,
    );
    if (atual.signal.aborted) return;
    setGerando(false);
    if (r.tipo === 'erro') return setErro(r.mensagem ?? ERROS[r.codigo]);
    const { texto, conhecimentoGeral } = separarResposta(r.texto, escolhidas.length);
    setResumo({ texto, conhecimentoGeral, usadas: escolhidas, fora: foraDoLimite });
  };

  return (
    <section className="mx-auto mt-4 w-full max-w-3xl space-y-3 rounded-xl border border-border bg-card p-4" aria-label="Resumo para revisão">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" onClick={() => void gerar()} disabled={gerando} className="rounded-xl shadow-none">
          <Sparkles aria-hidden="true" />
          {gerando ? 'Gerando...' : resumo ? 'Gerar de novo' : 'Resumo para revisão'}
        </Button>
        <p className="text-xs text-muted-foreground">Envia suas anotações deste assunto à Cloudflare.</p>
      </div>
      {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
      {resumo && (
        <div className="space-y-3 text-sm text-foreground">
          <p className="text-xs text-muted-foreground">Gerado por IA, confira.</p>
          <p className="whitespace-pre-wrap">{resumo.texto}</p>
          {resumo.conhecimentoGeral && (
            <div className="rounded-lg border border-dashed border-warning p-3">
              <p className="mb-1 text-xs font-semibold text-warning">Fora das suas anotações: confira numa fonte confiável</p>
              <p className="whitespace-pre-wrap">{resumo.conhecimentoGeral}</p>
            </div>
          )}
          {resumo.fora > 0 && (
            <p className="text-xs text-muted-foreground">Anotações que ficaram de fora pelo limite: {resumo.fora}.</p>
          )}
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">Anotações usadas</summary>
            {resumo.usadas.map((n) => (
              <p key={n.numero} className="mt-1 whitespace-pre-wrap">[{n.numero}] {n.texto}</p>
            ))}
          </details>
        </div>
      )}
    </section>
  );
}
