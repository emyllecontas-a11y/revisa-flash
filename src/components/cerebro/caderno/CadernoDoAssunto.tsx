// Botão "Caderno" e a janela com as anotações do assunto organizadas pela IA.
import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { BookOpen, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAppUser } from '@/contexts/UserContext';
import { assinaturaDasNotas, juntarCadernos, montarLotes, numerosNaoAnotados } from '@/lib/caderno/caderno';
import { cn } from '@/lib/utils';
import { carregarCaderno, salvarCaderno, type AlvoDoCaderno, type CadernoSalvo } from '@/services/cadernoDoAssuntoService';
import { observarDicionario } from '@/services/notas/dicionarioDeAssuntos';
import { chavesDoAssunto, notaDoAssunto } from '@/services/notas/historicoDoAssunto';
import { observarNotas } from '@/services/notas/notasRepositorio';
import type { StudyNote } from '@/services/notas/tipos';
import { perguntarIa, type CodigoErroPergunta } from '@/services/perguntarIa';

const ERROS: Record<CodigoErroPergunta, string> = {
  nao_configurada: 'A IA está desligada ou não foi configurada.',
  limite_diario: 'O limite gratuito de hoje acabou. Tente amanhã.',
  sem_internet: 'Sem internet. Suas anotações continuam salvas.',
  erro: 'Não foi possível montar o caderno.',
};

export function CadernoDoAssunto({ tipo, id, nome, className }: {
  tipo: AlvoDoCaderno['tipo'];
  id: string;
  nome: string;
  className?: string;
}) {
  const { user } = useAppUser();
  const [aberto, setAberto] = useState(false);
  if (!user?.id) return null;
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setAberto(true)}
        aria-label={`Abrir caderno de ${nome}`}
        className={cn('h-7 gap-1.5 rounded-full px-2.5 text-xs font-medium shadow-none', className)}
      >
        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
        Caderno
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Caderno: {nome}</DialogTitle>
            <DialogDescription>Suas anotações organizadas para revisar. As originais não mudam.</DialogDescription>
          </DialogHeader>
          {aberto && <Conteudo key={`${tipo}|${id}`} alvo={{ userId: user.id, tipo, assuntoId: id }} nome={nome} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** As mesmas anotações que aparecem na página do assunto. */
function useNotasDoAssunto({ userId, tipo, assuntoId }: AlvoDoCaderno) {
  const [notas, setNotas] = useState<StudyNote[] | null>(null);
  const [chaves, setChaves] = useState<Set<string> | null>(null);
  useEffect(() => {
    let vivo = true;
    const parar: (() => void)[] = [];
    const guardar = (fn: () => void) => (vivo ? parar.push(fn) : fn());
    observarNotas(userId, (l) => vivo && setNotas(l)).then(guardar).catch(() => {});
    observarDicionario(userId, (dicionario) => {
      const assunto = dicionario.find((a) => a.tipo === tipo && a.id === assuntoId);
      if (vivo) setChaves(assunto ? chavesDoAssunto(assunto, dicionario) : new Set());
    }).then(guardar).catch(() => {});
    return () => {
      vivo = false;
      parar.forEach((fn) => fn());
    };
  }, [userId, tipo, assuntoId]);

  if (!notas || !chaves) return null;
  const doAssunto = notas.filter((n) => notaDoAssunto(n, chaves));
  const ids = new Set(doAssunto.map((n) => n.id));
  return doAssunto.filter((n) => !(n.conflito_de && ids.has(n.conflito_de)));
}

function Conteudo({ alvo, nome }: { alvo: AlvoDoCaderno; nome: string }) {
  const notas = useNotasDoAssunto(alvo);
  const [caderno, setCaderno] = useState<CadernoSalvo | null | undefined>(undefined);
  const [progresso, setProgresso] = useState('');
  const [erro, setErro] = useState('');
  const [fora, setFora] = useState(0);
  const controle = useRef<AbortController | null>(null);

  useEffect(() => {
    let vivo = true;
    void carregarCaderno(alvo).then((c) => vivo && setCaderno(c));
    return () => {
      vivo = false;
      controle.current?.abort();
    };
    // alvo não muda: o componente é recriado a cada assunto
  }, []);

  if (caderno === undefined || notas === null) return <p role="status" className="text-sm text-muted-foreground">Abrindo...</p>;

  const temAnotacao = notas.some((n) => n.texto.trim());
  const assinatura = assinaturaDasNotas(notas);
  const desatualizado = !!caderno && temAnotacao && caderno.assinatura !== assinatura;
  const suspeitos = caderno ? numerosNaoAnotados(caderno.conteudo, notas) : [];

  const gerar = async () => {
    const { lotes, fora: sobrou } = montarLotes(notas);
    const atual = new AbortController();
    controle.current = atual;
    setErro('');
    const partes: string[] = [];
    for (const [i, lote] of lotes.entries()) {
      setProgresso(lotes.length > 1 ? `Organizando parte ${i + 1} de ${lotes.length}...` : 'Organizando...');
      const r = await perguntarIa(
        { tarefa: 'caderno', assunto: nome.slice(0, 300), pergunta: 'caderno', anotacoes: lote },
        atual.signal,
      );
      if (atual.signal.aborted) return;
      if (r.tipo === 'erro') {
        setProgresso('');
        setErro(r.mensagem ?? ERROS[r.codigo]);
        return;
      }
      partes.push(r.texto);
    }
    const salvo = await salvarCaderno(alvo, {
      conteudo: juntarCadernos(partes),
      assinatura,
      atualizadoEm: new Date().toISOString(),
      naNuvem: false,
    });
    if (atual.signal.aborted) return;
    setFora(sobrou);
    setCaderno(salvo);
    setProgresso('');
  };

  return (
    <div className="space-y-4">
      {!temAnotacao && !caderno && (
        <p className="text-sm text-muted-foreground">Ainda não há anotações neste assunto.</p>
      )}
      {temAnotacao && (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" onClick={() => void gerar()} disabled={!!progresso} className="rounded-xl shadow-none">
            <Sparkles aria-hidden="true" />
            {progresso || (caderno ? 'Atualizar caderno' : 'Montar caderno')}
          </Button>
          <p className="text-xs text-muted-foreground">Envia suas anotações à Cloudflare. Não inclua dados de pacientes.</p>
        </div>
      )}
      {desatualizado && <p className="text-sm text-warning">Suas anotações mudaram depois deste caderno.</p>}
      {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
      {fora > 0 && <p className="text-sm text-warning">Assunto grande demais: {fora} trechos ficaram de fora. Abra o caderno por tópico.</p>}
      {caderno && (
        <>
          <p className="text-xs text-muted-foreground">
            Organizado por IA, confira. Atualizado em {new Date(caderno.atualizadoEm).toLocaleDateString('pt-BR')}.
          </p>
          {!caderno.naNuvem && (
            <p role="alert" className="text-sm text-warning">Salvo só neste aparelho. Abra de novo com internet para enviar à nuvem.</p>
          )}
          {suspeitos.length > 0 && (
            <p className="text-sm text-warning">Confira estes números, que não estão nas suas anotações: {suspeitos.join(', ')}</p>
          )}
          <article className="space-y-2 rounded-xl border border-border bg-card p-4 text-sm leading-relaxed text-foreground">
            <ReactMarkdown
              disallowedElements={['img', 'a']}
              unwrapDisallowed
              components={{
                h1: ({ children }) => <h3 className="mt-4 font-display text-base font-bold text-primary">{children}</h3>,
                h2: ({ children }) => <h3 className="mt-4 border-b border-border pb-1 font-display text-base font-bold text-primary first:mt-0">{children}</h3>,
                h3: ({ children }) => <h4 className="mt-3 font-semibold">{children}</h4>,
                ul: ({ children }) => <ul className="list-disc space-y-1 pl-5">{children}</ul>,
                ol: ({ children }) => <ol className="list-decimal space-y-1 pl-5">{children}</ol>,
                strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
              }}
            >
              {caderno.conteudo}
            </ReactMarkdown>
          </article>
        </>
      )}
    </div>
  );
}
