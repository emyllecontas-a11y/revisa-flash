import { useState, useEffect, useRef } from 'react';
import { Navigate, useParams, useNavigate } from 'react-router-dom';
import { AppShell } from '@/components/app-shell';
import { useAppUser } from '@/contexts/UserContext';
import { lerNota, alterarNota, observarNotas } from '@/services/notas/notasRepositorio';
import type { StudyNote } from '@/services/notas/tipos';
import { PainelVizinhanca } from '@/components/cerebro/PainelVizinhanca';
import { derivarConexoes } from '@/lib/notas/zettelkasten';
import { PainelConexoesIa } from '@/components/cerebro/conexoes/PainelConexoesIa';
import { CardsDaFicha } from '@/components/integracoes/CardsDaFicha';
import { QuestoesDaNota } from '@/components/integracoes/QuestoesDaNota';
import { useRecursosDesktop } from '@/hooks/useRecursosDesktop';
import { ArrowLeft, Save, Calendar } from 'lucide-react';

export default function NotaIndividualPage() {
  const desktop = useRecursosDesktop();
  const { id } = useParams<{ id: string }>();
  const { user } = useAppUser();
  if (!desktop) return <Navigate to="/" replace />;
  // key: trocar de ficha ou de conta começa a tela do zero
  return <Ficha key={`${user?.id}|${id}`} />;
}

function Ficha() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAppUser();

  const [nota, setNota] = useState<StudyNote | null>(null);
  const [todasNotas, setTodasNotas] = useState<StudyNote[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [textoEditado, setTextoEditado] = useState('');
  const [salvando, setSalvando] = useState(false);
  const ultimoTexto = useRef('');

  useEffect(() => {
    if (!user?.id || !id) return;
    let cancelado = false;

    lerNota(user.id, id).then((n) => {
      if (!cancelado && n) {
        setNota(n);
        ultimoTexto.current = n.texto;
        setTextoEditado(n.texto);
        setCarregando(false);
      } else if (!cancelado) {
        setCarregando(false);
      }
    });

    const unsub = observarNotas(user.id, (lista) => {
      if (!cancelado) {
        setTodasNotas(lista);
        const atualizada = lista.find((n) => n.id === id);
        if (atualizada) {
          setNota(atualizada);
          // Se o usuário não estiver editando ativamente, sincroniza o texto
          setCartaTextoSeNecessario(atualizada.texto);
        }
      }
    });

    return () => {
      cancelado = true;
      unsub.then((u) => u?.());
    };
  }, [user?.id, id]);

  const setCartaTextoSeNecessario = (textoServidor: string) => {
    // Só atualiza se o campo local estiver idêntico ao anterior para não sobrescrever digitação
    const anterior = ultimoTexto.current;
    ultimoTexto.current = textoServidor;
    setTextoEditado((prev) => (prev === anterior ? textoServidor : prev));
  };

  const handleSalvar = async () => {
    if (!user?.id || !id) return;
    setSalvando(true);
    try {
      await alterarNota(user.id, id, { texto: textoEditado });
      setNota((prev) => (prev ? { ...prev, texto: textoEditado } : null));
    } finally {
      setSalvando(false);
    }
  };

  if (carregando) {
    return (
      <AppShell breadcrumb="Ficha">
        <div className="p-8 text-center text-muted-foreground text-sm">Carregando anotação...</div>
      </AppShell>
    );
  }

  if (!nota) {
    return (
      <AppShell breadcrumb="Ficha não encontrada">
        <div className="p-8 text-center space-y-4">
          <p className="text-sm text-destructive font-medium">Anotação não encontrada ou excluída.</p>
          <button
            onClick={() => navigate('/cerebro')}
            className="px-4 py-2 rounded bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90"
          >
            Voltar para o Cérebro
          </button>
        </div>
      </AppShell>
    );
  }

  const vizinhanca = derivarConexoes(nota, todasNotas);

  return (
    <AppShell breadcrumb="Ficha e Vizinhança">
      <div className="max-w-4xl mx-auto p-4 md:p-6 space-y-6">
        {/* Cabeçalho de navegação */}
        <div className="flex items-center justify-between">
          <button
            onClick={() => navigate(`/cerebro?dia=${nota.dia}`)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-4 w-4" /> Voltar para o Diário ({nota.dia})
          </button>
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            <Calendar className="h-3.5 w-3.5" />
            <span>Criada em {new Date(nota.created_at).toLocaleDateString('pt-BR')}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Editor e Nota (2 colunas) */}
          <div className="md:col-span-2 space-y-4">
            <div className="rounded-xl border border-border/80 bg-card p-4 shadow-xs space-y-3">
              <label className="block text-xs font-semibold text-foreground uppercase tracking-wider">
                Conteúdo da Ficha
              </label>
              <textarea
                value={textoEditado}
                onChange={(e) => setTextoEditado(e.target.value)}
                rows={12}
                className="w-full rounded-lg border border-border bg-background p-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 resize-y"
                placeholder="Escreva sua ficha aqui. Use [[Título]] para ligar a outras notas."
              />
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-muted-foreground">
                  Dica: digite <code className="bg-muted px-1 py-0.5 rounded">[[Nome da Nota]]</code> para conectar automaticamente.
                </span>
                <button
                  onClick={handleSalvar}
                  disabled={salvando || textoEditado === nota.texto}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90 disabled:opacity-50 transition-colors shadow-xs"
                >
                  <Save className="h-3.5 w-3.5" />
                  {salvando ? 'Salvando...' : 'Salvar Alterações'}
                </button>
              </div>
            </div>
          </div>

          {/* Painel de Vizinhança (1 coluna) */}
          <div className="space-y-4">
            {user?.id && <CardsDaFicha userId={user.id} nota={nota} texto={textoEditado} />}
            {user?.id && <QuestoesDaNota userId={user.id} notaId={nota.id} />}
            {/* As repetidas aparecem no painel próprio, com as ações */}
            <PainelVizinhanca vizinhanca={vizinhanca} duplicatas={[]} />
            {user?.id && (
              <PainelConexoesIa
                userId={user.id}
                nota={nota}
                textoNaoSalvo={textoEditado !== nota.texto}
                ligadasNoAparelho={[...vizinhanca.saida, ...vizinhanca.entrada].map((l) => l.notaId)}
              />
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
