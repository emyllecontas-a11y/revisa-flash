// /cerebro/mapa — desenho das conexões. Só leitura.
import { useMemo, useState } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { Button } from '@/components/ui/button';
import { useConexoes } from '@/components/cerebro/conexoes/useConexoes';
import { useAppUser } from '@/contexts/UserContext';
import { useRecursosDesktop } from '@/hooks/useRecursosDesktop';
import { extrairTituloNota } from '@/lib/notas/zettelkasten';
import { SEM_FILTROS, TIPOS_DE_LINHA, fichasDoMapa, montarMapa, posicionar } from '@/lib/zettel/mapa';

export default function MapaPage() {
  const desktop = useRecursosDesktop();
  const { user } = useAppUser();
  if (!desktop) return <Navigate to="/" replace />;
  return (
    <AppShell breadcrumb="Mapa das conexões">
      {user?.id && <Mapa key={user.id} userId={user.id} />}
    </AppShell>
  );
}

const CAMPO = 'rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground';

function Mapa({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const primeiraTela = useLocation().key === 'default';
  const [params, setParams] = useSearchParams();
  const dados = useConexoes(userId);
  const [filtros, setFiltros] = useState(SEM_FILTROS);
  const [selecionado, setSelecionado] = useState<string | null>(null);

  const fichas = useMemo(
    () => fichasDoMapa(dados, userId).sort((a, b) => b.dia.localeCompare(a.dia) || a.id.localeCompare(b.id)),
    [dados.notas, dados.hashes, userId],
  );
  const centro = params.get('centro') ?? (fichas[0] ? `f:${fichas[0].id}` : '');
  const mapa = useMemo(
    () => montarMapa(dados, userId, centro, filtros),
    [dados.notas, dados.dicionario, dados.analises, dados.links, dados.hashes, userId, centro, filtros],
  );
  const posicoes = useMemo(() => posicionar(mapa.nos.map((n) => n.id)), [mapa]);

  if (dados.erro) return <p role="alert" className="p-8 text-center text-sm text-destructive">Não foi possível abrir o mapa. Recarregue a página.</p>;
  if (dados.carregando) return <p role="status" className="p-8 text-center text-sm text-muted-foreground">Carregando...</p>;

  const escolhido = mapa.nos.find((n) => n.id === selecionado);
  const nomes = new Map(mapa.nos.map((n) => [n.id, n.nome]));
  const clicar = (id: string, rota: string) => (selecionado === id ? navigate(rota) : setSelecionado(id));
  const centralizar = (id: string) => {
    setSelecionado(null);
    setParams({ centro: id });
  };
  const disciplinas = dados.dicionario.filter((a) => a.tipo === 'disciplina');

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
      <Button type="button" variant="ghost" size="sm" onClick={() => (primeiraTela ? navigate('/cerebro') : navigate(-1))}>
        <ArrowLeft aria-hidden="true" /> Voltar
      </Button>
      <h1 className="font-display text-2xl font-bold text-foreground">Mapa das conexões</h1>

      {fichas.length === 0 ? (
        <p className="rf-card p-5 text-sm text-foreground/60">Ainda não há anotações. Escreva no diário para o mapa aparecer.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <select aria-label="Centro do mapa" className={`${CAMPO} max-w-xs`} value={centro} onChange={(e) => centralizar(e.target.value)}>
              {!centro.startsWith('f:') && <option value={centro}>{nomes.get(centro) ?? 'Conceito'}</option>}
              {fichas.map((n) => (
                <option key={n.id} value={`f:${n.id}`}>{extrairTituloNota(n.texto, n.id)}</option>
              ))}
            </select>
            <select aria-label="Disciplina" className={CAMPO} value={filtros.disciplinaId} onChange={(e) => setFiltros({ ...filtros, disciplinaId: e.target.value })}>
              <option value="">Todas as disciplinas</option>
              {disciplinas.map((d) => <option key={d.id} value={d.id}>{d.nome}</option>)}
            </select>
            <select aria-label="Tipo de ligação" className={CAMPO} value={filtros.tipo} onChange={(e) => setFiltros({ ...filtros, tipo: e.target.value })}>
              <option value="">Todas as ligações</option>
              {TIPOS_DE_LINHA.map(([valor, nome]) => <option key={valor} value={valor}>{nome}</option>)}
            </select>
            <label className="flex items-center gap-2 text-sm text-foreground">
              <input type="checkbox" checked={filtros.sugestoes} onChange={(e) => setFiltros({ ...filtros, sugestoes: e.target.checked })} />
              Mostrar sugestões
            </label>
          </div>

          {!mapa.encontrado ? (
            <p role="alert" className="rf-card p-5 text-sm text-foreground/60">Anotação não encontrada. Escolha outro centro acima.</p>
          ) : (
            <>
              {mapa.cortou && (
                <p role="status" className="text-sm text-amber-600 dark:text-amber-400">
                  Há mais conexões do que cabem. O mapa mostra até 60 itens e 150 linhas.
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                Linha cheia: certa ou aceita. Tracejada: sugestão. Quadrado: conceito. Círculo: anotação. Clique para ver, clique de novo para abrir.
              </p>
              <svg viewBox="0 0 1000 800" className="rf-card w-full" role="group" aria-label="Desenho das conexões">
                {mapa.linhas.map((l) => {
                  const a = posicoes.get(l.a)!;
                  const b = posicoes.get(l.b)!;
                  return (
                    <line key={`${l.a}|${l.b}|${l.tipo}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                      className="stroke-foreground/30" strokeWidth={1.5} strokeDasharray={l.sugestao ? '7 6' : undefined}>
                      <title>{`${l.rotulo}${l.sugestao ? ' (sugestão)' : ''}`}</title>
                    </line>
                  );
                })}
                {mapa.nos.map((n) => {
                  const p = posicoes.get(n.id)!;
                  const forma = n.id === selecionado ? 'fill-primary stroke-foreground' : n.id === centro ? 'fill-primary stroke-primary' : 'fill-card stroke-primary';
                  return (
                    <g key={n.id} role="button" tabIndex={0} aria-pressed={n.id === selecionado} aria-label={n.nome}
                      className="cursor-pointer outline-none [&:focus-visible>text]:underline [&:focus-visible>*]:stroke-foreground"
                      onClick={() => clicar(n.id, n.rota)}
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter' && e.key !== ' ') return;
                        e.preventDefault();
                        clicar(n.id, n.rota);
                      }}>
                      {n.classe === 'ficha'
                        ? <circle cx={p.x} cy={p.y} r={13} strokeWidth={3} className={forma} />
                        : <rect x={p.x - 12} y={p.y - 12} width={24} height={24} rx={4} strokeWidth={3} className={forma} />}
                      <text x={p.x} y={p.y + 29} textAnchor="middle" fontSize={13} className="fill-foreground">
                        {n.nome.length > 18 ? `${n.nome.slice(0, 17)}…` : n.nome}
                      </text>
                    </g>
                  );
                })}
              </svg>

              {escolhido && (
                <div className="rf-card space-y-2 p-4" aria-live="polite">
                  <h2 className="font-display text-base font-semibold text-foreground">{escolhido.nome}</h2>
                  <p className="whitespace-pre-wrap text-sm text-foreground/60">{escolhido.resumo}</p>
                  <div className="flex gap-2">
                    <Button type="button" size="sm" onClick={() => navigate(escolhido.rota)}>Abrir</Button>
                    {escolhido.id !== centro && (
                      <Button type="button" size="sm" variant="outline" onClick={() => centralizar(escolhido.id)}>Centralizar aqui</Button>
                    )}
                  </div>
                </div>
              )}

              <section className="rf-card p-4">
                <h2 className="font-display text-base font-semibold text-foreground">Lista das conexões</h2>
                {mapa.linhas.length === 0 ? (
                  <p className="mt-2 text-sm text-foreground/60">Nenhuma conexão com estes filtros.</p>
                ) : (
                  <ul className="mt-2 space-y-1 text-sm text-foreground">
                    {mapa.linhas.map((l) => (
                      <li key={`${l.a}|${l.b}|${l.tipo}`}>
                        <button type="button" className="underline-offset-2 hover:underline" onClick={() => setSelecionado(l.a)}>{nomes.get(l.a)}</button>
                        <span className="text-foreground/60"> — {l.rotulo}{l.sugestao ? ' (sugestão)' : ''} — </span>
                        <button type="button" className="underline-offset-2 hover:underline" onClick={() => setSelecionado(l.b)}>{nomes.get(l.b)}</button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}
