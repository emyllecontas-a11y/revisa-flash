// /cerebro/conceito/:chave — fichas do conceito e conceitos vizinhos.
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { Button } from '@/components/ui/button';
import { ChipDeConceito } from '@/components/cerebro/conexoes/ChipDeConceito';
import { useConexoes } from '@/components/cerebro/conexoes/useConexoes';
import { LinkDoMapa } from '@/components/integracoes/NavegacaoDoAssunto';
import { PainelCardsRelacionados } from '@/components/integracoes/PainelCardsRelacionados';
import { useAppUser } from '@/contexts/UserContext';
import { useRecursosDesktop } from '@/hooks/useRecursosDesktop';
import { extrairTituloNota } from '@/lib/notas/zettelkasten';
import { conceitosDaFicha } from '@/lib/zettel/analise';
import { acharNoCatalogo, gerarChaveConceito } from '@/lib/zettel/conceitos';
import type { ConceitoNota } from '@/lib/zettel/tipos';

export default function ConceitoPage() {
  const desktop = useRecursosDesktop();
  const { user } = useAppUser();
  const { chave } = useParams();
  if (!desktop) return <Navigate to="/" replace />;
  if (!chave) return <Navigate to="/cerebro" replace />;
  return (
    <AppShell breadcrumb="Conceito">
      {user?.id && <Conceito key={`${user.id}|${chave}`} userId={user.id} chave={chave} />}
    </AppShell>
  );
}

function Conceito({ userId, chave }: { userId: string; chave: string }) {
  const navigate = useNavigate();
  const primeiraTela = useLocation().key === 'default';
  const dados = useConexoes(userId);

  if (dados.erro) return <p role="alert" className="p-8 text-center text-sm text-destructive">Não foi possível abrir este conceito.</p>;
  if (dados.carregando) return <p role="status" className="p-8 text-center text-sm text-muted-foreground">Carregando...</p>;

  const assunto = acharNoCatalogo(chave, dados.dicionario);
  if (assunto) return <Navigate to={`/cerebro/assunto/${assunto.tipo}/${assunto.id}`} replace />;

  const bate = (c: ConceitoNota) => c.chave === chave || c.sinonimos.some((s) => gerarChaveConceito(s) === chave);
  const fichas = dados.notas
    .map((nota) => ({ nota, conceitos: conceitosDaFicha(nota.id, dados.analises, dados.links, dados.hashes) }))
    .filter((f) => f.conceitos.some(bate))
    .sort((a, b) => b.nota.dia.localeCompare(a.nota.dia));
  const nome = fichas[0]?.conceitos.find(bate)?.nomeOriginal ?? chave;
  const doConceito = fichas.flatMap((f) => f.conceitos.filter(bate));
  const nomes = [nome, ...doConceito.flatMap((c) => [c.nomeOriginal, ...c.sinonimos])];
  // Tópicos e subtópicos confirmados das anotações deste conceito
  const assuntos = dados.dicionario.filter(
    (a) =>
      a.tipo !== 'disciplina' &&
      fichas.some((f) => f.nota.vinculos.some((v) => !v.sugestao && v.tipo === a.tipo && v.alvo_id === a.id)),
  );
  const vizinhos = new Map<string, ConceitoNota>();
  for (const f of fichas) {
    for (const c of f.conceitos) {
      if (!bate(c)) vizinhos.set(c.chave, c);
      for (const amplo of c.amplos) {
        const k = gerarChaveConceito(amplo);
        if (k && k !== chave && !vizinhos.has(k)) {
          vizinhos.set(k, { chave: k, nomeOriginal: amplo, sinonimos: [], amplos: [] });
        }
      }
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <Button type="button" variant="ghost" size="sm" onClick={() => (primeiraTela ? navigate('/cerebro') : navigate(-1))}>
        <ArrowLeft aria-hidden="true" /> Voltar
      </Button>
      <h1 className="font-display text-2xl font-bold text-foreground">{nome}</h1>
      <nav aria-label="Assuntos deste conceito" className="flex flex-wrap items-center gap-1.5 text-foreground/70">
        {assuntos.map((a) => (
          <Link
            key={`${a.tipo}:${a.id}`}
            to={`/cerebro/assunto/${a.tipo}/${a.id}`}
            className="rounded-full border border-border px-2.5 py-1 text-xs font-medium hover:border-primary/50 hover:text-primary"
          >
            {a.nome}
          </Link>
        ))}
        <LinkDoMapa centro={`c:${doConceito[0]?.chave ?? chave}`} />
      </nav>

      {fichas.length === 0 ? (
        <p className="rf-card p-5 text-sm text-foreground/60">Nenhuma anotação com este conceito agora.</p>
      ) : (
        <ul className="space-y-2">
          {fichas.map(({ nota }) => (
            <li key={nota.id} className="rf-card p-4">
              <Link to={`/cerebro/nota/${nota.id}`} className="text-sm font-semibold text-foreground hover:underline">
                {extrairTituloNota(nota.texto, nota.id)}
              </Link>
              <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-xs text-foreground/60">{nota.texto}</p>
            </li>
          ))}
        </ul>
      )}

      <PainelCardsRelacionados userId={userId} alvo={{ tipo: 'conceito', nomes }} notas={fichas.map((f) => f.nota)} />

      {vizinhos.size > 0 && (
        <section className="rf-card p-5">
          <h2 className="font-display text-base font-semibold text-foreground">Conceitos vizinhos</h2>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {[...vizinhos.values()].map((c) => (
              <ChipDeConceito key={c.chave} conceito={c} dicionario={dados.dicionario} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
