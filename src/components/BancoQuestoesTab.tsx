// src/components/BancoQuestoesTab.tsx
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useAppUser } from "@/contexts/UserContext";
import { useToast } from "@/hooks/useToast";
import {
  getQuestaoIdsFeitas,
  type QuestaoBanco,
} from "@/services/bancoQuestoesService";
import {
  buscarPaginaBancoV2,
  buscarIdsBancoV2,
  buscarIdsSorteadosBanco,
  buscarQuestoesCompletasPorIds,
  getFacetasBanco,
  salvarQuestoesNoLocal,
  getQuestoesLocaisPorIds,
  type FiltrosBancoV2,
  type FacetasBanco,
} from "@/services/bancoQuestoesRemoto";
import {
  getPastasCaderno,
  getCadernos,
  criarPastaCaderno,
  criarCaderno,
  atualizarCaderno,
  excluirCaderno,
  atualizarPasta,
  excluirPasta,
  adicionarQuestoesAoCaderno,
  getIdsQuestoesDoCaderno,
  type PastaCaderno,
  type Caderno
} from "@/services/cadernoService";
import {
  BookOpen, Search, Loader2, Play, Plus, Folder, X, CheckCircle2,
  ArrowLeft, FolderOpen, FileText, Pencil, Trash2, Filter, BarChart3, Shuffle, Grid
} from "lucide-react";
import { PlayerLivreModal } from "@/components/PlayerLivreModal";
import { BancoPlayerInline } from "@/components/BancoPlayerInline";
import { AvisoSemInternet } from "@/components/AvisoSemInternet";
import {
  gravarEstadoBanco,
  gravarFiltroBanco,
  gravarSessaoBanco,
  lerEstadoBanco,
  lerFiltroBanco,
  lerSessaoBanco,
  limparSessaoBanco,
  type EstadoPlayerBanco,
} from "@/lib/sessaoPersistida";
import { CadernoDetalhesModal } from "@/components/CadernoDetalhesModal";
import { CadernoRevisao } from "@/components/CadernoRevisao";
import { FiltroBanco } from "@/components/banco/FiltroBanco";
import {
  ESCOLHAS_VAZIAS,
  caminhosDaSelecao,
  rotuloDaChave,
  temEscolhas,
  type EscolhasFiltro,
} from "@/utils/filtroBanco";
import { SERIE_INICIAL, type SerieCaderno } from "@/utils/serieCaderno";
import { MISTO_INICIAL, type CadernoMisto } from "@/utils/cadernoMisto";
import { RelatorioDesempenhoModal } from "@/components/RelatorioDesempenhoModal";
import { useConfirm } from "@/components/ConfirmDialog";
import { getTaxonomia } from "@/services/taxonomiaService";
import { montarArvoreFiltro } from "@/utils/montarArvoreFiltro";
import { organizarPortuguesComoTec } from "@/utils/arvoreTecPortugues";
import { NotebookCard, NewNotebookCard, NotebookGrid } from "./NotebookCard";

type TipoFiltro = "" | "multipla_escolha" | "certo_errado";

type ViewMode = "questoes" | "cadernos";

function stripHtml(html: string) {
  if (!html) return '';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return doc.body.textContent || "";
}

/** Texto curto do filtro (usado no player e guardado junto com a sessão). */
function montarResumoFiltro(e: EscolhasFiltro, tipo: string, busca: string): string {
  const partes: string[] = [];
  e.selecao.forEach((c) => partes.push(rotuloDaChave(c)));
  e.bancas.forEach((b) => partes.push(b.trim()));
  e.anos.forEach((a) => partes.push(a));
  if (tipo) partes.push(tipo === "multipla_escolha" ? "Múltipla escolha" : "Certo/Errado");
  if (busca) partes.push(`Busca: "${busca}"`);
  return partes.join(" · ") || "Todas as questões";
}

const SEM_INTERNET_MSG = {
  titulo: "Sem internet por enquanto",
  descricao: "Para filtrar e sortear questões novas é preciso estar online. Quando a conexão voltar, é só tentar de novo.",
};

export function BancoQuestoesTab() {
  const { user } = useAppUser();
  const toast = useToast();
  const confirmDialog = useConfirm();

  const [viewMode, setViewMode] = useState<ViewMode>("questoes");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Banco consultado no servidor: guardamos só a página atual, os totais e as
  // opções de filtro — nunca o banco inteiro.
  const [questoesPagina, setQuestoesPagina] = useState<QuestaoBanco[]>([]);
  const [totalFiltrado, setTotalFiltrado] = useState(0);
  const [totalBase, setTotalBase] = useState(0);
  const [listaLoading, setListaLoading] = useState(true);
  const [erroLista, setErroLista] = useState<string | null>(null);
  const [facetas, setFacetas] = useState<FacetasBanco | null>(null);
  const [playlist, setPlaylist] = useState<QuestaoBanco[]>([]);
  const [carregandoPratica, setCarregandoPratica] = useState(false);
  const [buscaDebounced, setBuscaDebounced] = useState("");
  const [tentarListaDeNovo, setTentarListaDeNovo] = useState(0);

  const [pastas, setPastas] = useState<PastaCaderno[]>([]);
  const [cadernos, setCadernos] = useState<Caderno[]>([]);
  const [pastaSelecionada, setPastaSelecionada] = useState<string | null>(null);

  const [modalNovaPasta, setModalNovaPasta] = useState(false);
  const [modalEditarPasta, setModalEditarPasta] = useState<PastaCaderno | null>(null);
  const [modalNovoCaderno, setModalNovoCaderno] = useState(false);
  const [modalEditarCaderno, setModalEditarCaderno] = useState<Caderno | null>(null);
  const [modalPraticar, setModalPraticar] = useState(false);
  const [cadernoAberto, setCadernoAberto] = useState<Caderno | null>(null);
  const [cadernoRevisando, setCadernoRevisando] = useState<Caderno | null>(null);

  // Inline practice mode
  const [praticando, setPraticando] = useState<{ on: boolean; start: number }>({ on: false, start: 0 });
  // Estado do player guardado no aparelho (quando a sessão é retomada).
  const [estadoRestaurado, setEstadoRestaurado] = useState<EstadoPlayerBanco | null>(null);
  const [filtrosCarregados, setFiltrosCarregados] = useState(false);
  const sessaoRestauradaPara = useRef<string | null>(null);
  const jaCarregouRef = useRef(false);

  const [modalFiltro, setModalFiltro] = useState(false);
  const [modalRelatorio, setModalRelatorio] = useState(false);

  const [fTipo, setFTipo] = useState<TipoFiltro>("");
  // Filtro por várias escolhas (tópicos, bancas e anos).
  const [escolhas, setEscolhas] = useState<EscolhasFiltro>(ESCOLHAS_VAZIAS);
  // "Em série": fica aqui para sobreviver ao fechar e abrir o filtro.
  const [serie, setSerie] = useState<SerieCaderno>(SERIE_INICIAL);
  // Blocos do caderno misto: também sobrevivem ao fechar e abrir o filtro.
  const [misto, setMisto] = useState<CadernoMisto>(MISTO_INICIAL);
  const [busca, setBusca] = useState("");
  const [selecionadas, setSelecionadas] = useState<Set<string>>(new Set());

  const [qtdAdicionar, setQtdAdicionar] = useState("10");
  const [cadernoDestino, setCadernoDestino] = useState("");
  const [adicionando, setAdicionando] = useState(false);

  const [paginaAtual, setPaginaAtual] = useState(1);
  const itensPorPagina = 25;

  // Filtro "Ocultar questões já feitas"
  const [ocultarFeitas, setOcultarFeitas] = useState(false);
  const [feitasLoading, setFeitasLoading] = useState(false);
  const [questoesFeitasIds, setQuestoesFeitasIds] = useState<Set<string>>(new Set());

  // Carrega o que NÃO é a lista de questões: pastas, cadernos e as opções dos
  // filtros (estas últimas vêm de cache de 10 min). A lista tem efeito próprio.
  const load = useCallback(async () => {
    if (!user?.id) return;
    // Só mostra o "carregando" da tela toda na primeira vez. Recarregar depois
    // (volta da internet, evento de cadernos) não pode trocar a tela por um
    // spinner: isso desmontaria o player e apagaria a sessão em andamento.
    if (!jaCarregouRef.current) setLoading(true);
    setError(null);
    try {
      const [rf, r3, r4] = await Promise.all([
        getFacetasBanco(),
        getPastasCaderno(user.id),
        getCadernos(user.id),
      ]);
      if (rf.success) setFacetas(rf.data);
      if (r3.success && r3.data) setPastas(r3.data);
      if (r4.success && r4.data) setCadernos(r4.data);
      jaCarregouRef.current = true;
    } catch (e: any) {
      // Depois de carregado uma vez, falha (ex.: sem internet) não vira tela de erro.
      if (!jaCarregouRef.current) setError(e?.message || "Erro inesperado.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  // Filtros enviados ao servidor. A busca só dispara depois que a pessoa para
  // de digitar (debounce), para não consultar a cada letra.
  useEffect(() => {
    const t = setTimeout(() => setBuscaDebounced(busca), 350);
    return () => clearTimeout(t);
  }, [busca]);

  // Ids escondidos por "Ocultar questões já feitas".
  const excluirIds = useMemo(
    () => (ocultarFeitas && questoesFeitasIds.size > 0 ? Array.from(questoesFeitasIds) : undefined),
    [ocultarFeitas, questoesFeitasIds]
  );

  // Árvore do filtro: só o que existe no banco; a lista padrão apenas ordena.
  const arvoreFiltro = useMemo(
    () => montarArvoreFiltro(facetas?.hierarquia || [], getTaxonomia()),
    [facetas]
  );
  // Português aparece na organização do Tec (só na tela).
  const arvoreNova = useMemo(() => organizarPortuguesComoTec(arvoreFiltro), [arvoreFiltro]);

  // Mesmo filtro no formato novo (_v2): várias disciplinas/assuntos, bancas e anos.
  const filtrosV2 = useMemo<FiltrosBancoV2>(() => ({
    caminhos: caminhosDaSelecao(escolhas.selecao, arvoreNova),
    bancas: escolhas.bancas,
    anos: escolhas.anos,
    tipo: fTipo,
    busca: buscaDebounced,
    excluirIds,
  }), [escolhas, arvoreNova, fTipo, buscaDebounced, excluirIds]);

  // Busca a página atual no servidor sempre que filtro ou página mudam.
  useEffect(() => {
    if (!user?.id) return;
    let cancelado = false;
    setListaLoading(true);
    const offsetAtual = (paginaAtual - 1) * itensPorPagina;
    buscarPaginaBancoV2(filtrosV2, offsetAtual, itensPorPagina).then((res) => {
      if (cancelado) return; // resposta antiga: já mudou o filtro/página
      if (res.success) {
        setQuestoesPagina(res.rows);
        setTotalFiltrado(res.total);
        setTotalBase(res.totalBase);
        setErroLista(null);
      } else {
        setErroLista(res.error);
      }
      setListaLoading(false);
    });
    return () => { cancelado = true; };
  }, [user?.id, filtrosV2, paginaAtual, tentarListaDeNovo]);

  useEffect(() => { load(); }, [load]);

  // Volta do ponto em que a pessoa parou: se havia uma sessão de prática, reabre
  // as MESMAS questões sorteadas, na mesma questão e com as mesmas respostas;
  // se havia só filtros, devolve os filtros. Funciona sem internet.
  useEffect(() => {
    if (!user?.id || sessaoRestauradaPara.current === user.id) return;
    sessaoRestauradaPara.current = user.id;
    const userId = user.id;

    const sessao = lerSessaoBanco(userId);
    const filtro = sessao?.filtro ?? lerFiltroBanco(userId);
    if (filtro) {
      setEscolhas({
        selecao: filtro.escolhas?.selecao ?? [],
        bancas: filtro.escolhas?.bancas ?? [],
        anos: filtro.escolhas?.anos ?? [],
      });
      setFTipo((filtro.tipo as TipoFiltro) ?? "");
      setBusca(filtro.busca ?? "");
      setOcultarFeitas(!!filtro.ocultarFeitas);
    }

    const abrir = (questoes: QuestaoBanco[]) => {
      if (questoes.length === 0) { limparSessaoBanco(userId); return; }
      setPlaylist(questoes);
      setEstadoRestaurado(lerEstadoBanco(userId));
      setPraticando({ on: true, start: Math.min(sessao?.inicio ?? 0, questoes.length - 1) });
    };

    if (sessao && sessao.ids.length > 0) {
      if (sessao.questoes && sessao.questoes.length > 0) {
        abrir(sessao.questoes);
      } else {
        // Sem cópia na sessão: lê do banco local (as questões da prática ficam lá).
        getQuestoesLocaisPorIds(sessao.ids)
          .then((locais) => {
            const porId = new Map(locais.map((q) => [String(q.id), q]));
            abrir(sessao.ids.map((id) => porId.get(String(id))).filter((q): q is QuestaoBanco => !!q));
          })
          .catch(() => limparSessaoBanco(userId));
      }
    }
    setFiltrosCarregados(true);
  }, [user?.id]);

  // Guarda os filtros da tela para não se perderem.
  useEffect(() => {
    if (!user?.id || !filtrosCarregados) return;
    gravarFiltroBanco(user.id, { escolhas, tipo: fTipo, busca, ocultarFeitas });
  }, [user?.id, filtrosCarregados, escolhas, fTipo, busca, ocultarFeitas]);

  // Listener para atualizar cadernos quando houver mudança externa (ex.: caderno semanal de erros)
  useEffect(() => {
    const handleCadernosUpdated = () => {
      if (user?.id) {
        load();
      }
    };
    window.addEventListener('cadernos-updated', handleCadernosUpdated);
    return () => window.removeEventListener('cadernos-updated', handleCadernosUpdated);
  }, [user?.id, load]);

  // Carrega IDs de questões já feitas (para o filtro "Ocultar questões já feitas")
  useEffect(() => {
    if (!user?.id || !ocultarFeitas) {
      if (!ocultarFeitas) setQuestoesFeitasIds(new Set());
      return;
    }
    let cancelled = false;
    setFeitasLoading(true);
    getQuestaoIdsFeitas(user.id).then((res) => {
      if (!cancelled) {
        if (res.success && res.data) setQuestoesFeitasIds(res.data);
        else setQuestoesFeitasIds(new Set());
        setFeitasLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, [user?.id, ocultarFeitas]);

  // Reset para página 1 quando o filtro "Ocultar feitas" muda
  useEffect(() => {
    setPaginaAtual(1);
  }, [ocultarFeitas]);

  useEffect(() => {
    setSelecionadas(new Set());
    setPaginaAtual(1);
  }, [fTipo, buscaDebounced, escolhas]);

  // ✅ CORRIGIDO: sem React.MouseEvent, compatível com NotebookCard
  const handleExcluirCaderno = async (c: Caderno) => {
    const ok = await confirmDialog({ title: "Excluir caderno?", description: `O caderno "${c.nome}" será apagado.`, confirmText: "Excluir", destructive: true });
    if (!ok || !user?.id) return;
    const res = await excluirCaderno(user.id, c.id);
    if (res.success) { load(); toast.success("Caderno excluído"); } else toast.error("Erro", { description: res.error });
  };

  const handleExcluirPasta = async (e: React.MouseEvent, p: PastaCaderno) => {
    e.stopPropagation();
    const ok = await confirmDialog({ title: "Excluir pasta?", description: `A pasta "${p.name}" será apagada.`, confirmText: "Excluir", destructive: true });
    if (!ok || !user?.id) return;
    const res = await excluirPasta(user.id, p.id);
    if (res.success) { if (pastaSelecionada === p.id) setPastaSelecionada(null); load(); toast.success("Pasta excluída"); } else toast.error("Erro", { description: res.error });
  };

  const handleAdicionarAleatorias = async () => {
    const n = parseInt(qtdAdicionar, 10);
    if (isNaN(n) || n < 1) { toast.error("Informe uma quantidade válida (≥ 1)."); return; }
    if (!cadernoDestino) { toast.error("Escolha um caderno de destino."); return; }
    if (totalFiltrado === 0) { toast.error("Nenhuma questão filtrada."); return; }

    setAdicionando(true);
    try {
      // O sorteio é feito no servidor, já descartando as que estão escondidas
      // pelo filtro e as que já estão no caderno de destino.
      const jaNoCaderno = await getIdsQuestoesDoCaderno(cadernoDestino);
      const excluir = new Set<string>(jaNoCaderno);
      (excluirIds || []).forEach((id) => excluir.add(id));

      const sorteio = await buscarIdsBancoV2({ ...filtrosV2, excluirIds: Array.from(excluir) }, { max: n, aleatorio: true });
      if (!sorteio.success) { toast.error("Erro ao sortear questões", { description: sorteio.error }); return; }
      if (sorteio.ids.length === 0) {
        toast.success("Todas as questões filtradas já estão nesse caderno.");
        return;
      }

      const ids = sorteio.ids;
      const res = await adicionarQuestoesAoCaderno(cadernoDestino, ids);

      if (res.success) {
        if (ids.length < n) {
          toast.success(`${ids.length} adicionada(s). Só havia ${ids.length} nova(s) disponível(is).`);
        } else {
          toast.success(`${ids.length} questão(ões) adicionada(s)!`);
        }
        load();
      } else {
        toast.error("Erro ao adicionar", { description: res.error });
      }
    } finally {
      setAdicionando(false);
    }
  };

  const handleAdicionarSelecionadas = async () => {
    if (selecionadas.size === 0) return;
    if (!cadernoDestino) { toast.error("Escolha um caderno de destino."); return; }

    setAdicionando(true);
    try {
      const existingIds = new Set(await getIdsQuestoesDoCaderno(cadernoDestino));

      const ids = Array.from(selecionadas).filter(id => !existingIds.has(id));
      if (ids.length === 0) {
        toast.success("Todas as questões selecionadas já estão nesse caderno.");
        return;
      }

      const res = await adicionarQuestoesAoCaderno(cadernoDestino, ids);

      if (res.success) {
        const duplicadas = selecionadas.size - ids.length;
        if (duplicadas > 0) {
          toast.success(`${ids.length} adicionada(s). ${duplicadas} já estava(m) no caderno.`);
        } else {
          toast.success(`${ids.length} questão(ões) adicionada(s)!`);
        }
        setSelecionadas(new Set());
        load();
      } else {
        toast.error("Erro ao adicionar", { description: res.error });
      }
    } finally {
      setAdicionando(false);
    }
  };

  const bancasDisponiveis = useMemo(() => facetas?.bancas || [], [facetas]);
  const anosDisponiveis = useMemo(() => facetas?.anos || [], [facetas]);

  const totalPaginas = Math.ceil(totalFiltrado / itensPorPagina);
  const totalBanco = facetas?.total ?? 0;
  const ocultas = ocultarFeitas ? Math.max(0, totalBase - totalFiltrado) : 0;

  // Prática: o player recebe uma JANELA de até 200 questões (completas, com
  // alternativas) a partir de `offset`, e não mais o banco inteiro.
  const iniciarPratica = async (offset: number, startIdx: number) => {
    if (carregandoPratica) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      toast.error(SEM_INTERNET_MSG.titulo, { description: SEM_INTERNET_MSG.descricao });
      return;
    }
    setCarregandoPratica(true);
    try {
      const res = await buscarPaginaBancoV2(filtrosV2, offset, 200, { completo: true });
      if (!res.success) { toast.error("Não foi possível carregar as questões", { description: res.error }); return; }
      if (res.rows.length === 0) { toast.error("Nenhuma questão para praticar."); return; }
      // Guarda no aparelho: tentativas e relatórios dependem das questões locais.
      await salvarQuestoesNoLocal(res.rows);
      const inicio = Math.min(startIdx, res.rows.length - 1);
      if (user?.id) {
        // Guarda a sessão: se a tela for recriada, volta nestas mesmas questões.
        gravarSessaoBanco(user.id, {
          ids: res.rows.map((q) => String(q.id)),
          questoes: res.rows,
          resumoFiltro: montarResumoFiltro(escolhas, fTipo, busca),
          filtro: { escolhas, tipo: fTipo, busca, ocultarFeitas },
          inicio,
        });
      }
      setEstadoRestaurado(null);
      setPlaylist(res.rows);
      setPraticando({ on: true, start: inicio });
    } finally {
      setCarregandoPratica(false);
    }
  };

  // "Praticar" do filtro novo: sorteia N questões do filtro e abre a mesma prática de sempre.
  // Devolve true se a prática abriu (o filtro então fecha).
  const praticarDoFiltro = async (novas: EscolhasFiltro, quantidade: number): Promise<boolean> => {
    if (carregandoPratica) return false;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      toast.error(SEM_INTERNET_MSG.titulo, { description: SEM_INTERNET_MSG.descricao });
      return false;
    }
    setCarregandoPratica(true);
    try {
      const sorteio = await buscarIdsSorteadosBanco({
        caminhos: caminhosDaSelecao(novas.selecao, arvoreNova),
        bancas: novas.bancas,
        anos: novas.anos,
        tipo: fTipo,
        busca: buscaDebounced,
        excluirIds,
      }, quantidade);
      if (!sorteio.success) { toast.error("Não foi possível sortear as questões", { description: sorteio.error }); return false; }
      if (sorteio.ids.length === 0) { toast.error("Nenhuma questão para praticar."); return false; }
      const res = await buscarQuestoesCompletasPorIds(sorteio.ids);
      if (!res.success) { toast.error("Não foi possível carregar as questões", { description: res.error }); return false; }
      if (res.rows.length === 0) { toast.error("Nenhuma questão para praticar."); return false; }
      await salvarQuestoesNoLocal(res.rows);
      if (user?.id) {
        // As questões sorteadas ficam guardadas: se a internet cair e a tela
        // for recriada, volta nestas MESMAS questões (sem sortear outras).
        gravarSessaoBanco(user.id, {
          ids: res.rows.map((q) => String(q.id)),
          questoes: res.rows,
          resumoFiltro: montarResumoFiltro(novas, fTipo, busca),
          filtro: { escolhas: novas, tipo: fTipo, busca, ocultarFeitas },
          inicio: 0,
        });
      }
      setEstadoRestaurado(null);
      setEscolhas(novas);
      setPlaylist(res.rows);
      setPraticando({ on: true, start: 0 });
      return true;
    } finally {
      setCarregandoPratica(false);
    }
  };

  // "Gerar caderno" do filtro novo. Atualiza só a lista de cadernos: usar load()
  // aqui mostraria o carregando da tela toda e fecharia o filtro.
  // criarCaderno já baixa as questões para o aparelho (garantirQuestoesLocais).
  const criarDoFiltro = async (nome: string, pastaId: string, ids: string[]) => {
    if (!user?.id) return { success: false, error: "Usuário não autenticado." };
    const res = await criarCaderno(user.id, nome, pastaId, ids);
    if (res.success) {
      const lista = await getCadernos(user.id);
      if (lista.success && lista.data) setCadernos(lista.data);
    }
    return res;
  };

  const temFiltroAtivo = !!(fTipo || busca) || temEscolhas(escolhas);
  const limparFiltros = () => { setFTipo(""); setBusca(""); setEscolhas(ESCOLHAS_VAZIAS); };
  const selecionarTodasFiltradas = async () => {
    const res = await buscarIdsBancoV2(filtrosV2, { max: 5000 });
    if (!res.success) { toast.error("Não foi possível selecionar todas", { description: res.error }); return; }
    setSelecionadas(new Set(res.ids));
    if (totalFiltrado > res.ids.length) toast.success(`Selecionadas as primeiras ${res.ids.length} questões.`);
  };
  const toggleSelecionada = (id: string) => { setSelecionadas(prev => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; }); };
  const cadernosFiltrados = useMemo(() => { if (!pastaSelecionada) return cadernos; if (pastaSelecionada === "sem-pasta") return cadernos.filter(c => !c.pasta_id); return cadernos.filter(c => c.pasta_id === pastaSelecionada); }, [cadernos, pastaSelecionada]);

  // Texto do filtro atual para o player inline (antes dos early returns para evitar erro #310)
  const textoDoFiltroAtual = useMemo(() => montarResumoFiltro(escolhas, fTipo, busca), [escolhas, fTipo, busca]);

  // Sair da prática descarta a sessão guardada.
  const sairDaPratica = () => {
    if (user?.id) limparSessaoBanco(user.id);
    setEstadoRestaurado(null);
    setPraticando({ on: false, start: 0 });
  };

  // Resumo curto para o botão do filtro.
  const rotuloFiltro = [
    escolhas.selecao.length > 0 ? `${escolhas.selecao.length} tópico${escolhas.selecao.length > 1 ? "s" : ""}` : "",
    escolhas.bancas.length > 0 ? `${escolhas.bancas.length} banca${escolhas.bancas.length > 1 ? "s" : ""}` : "",
    escolhas.anos.length > 0 ? `${escolhas.anos.length} ano${escolhas.anos.length > 1 ? "s" : ""}` : "",
  ].filter(Boolean).join(" · ");

  // Mostra loading enquanto carrega as questões OU enquanto carrega o set de "feitas" (se o filtro está ligado)
  // Com a prática aberta, nunca troca a tela por spinner/erro: o player precisa continuar montado.
  if (!praticando.on && (loading || (ocultarFeitas && feitasLoading))) return <div className="flex items-center justify-center min-h-[300px]"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  if (error && !praticando.on) return <div className="rf-card p-6 text-center"><p className="text-accent">{error}</p><button onClick={load} className="mt-4 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground">Tentar novamente</button></div>;

  return (
    <>
      {viewMode === "cadernos" ? (
        <div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button onClick={() => setViewMode("questoes")} className="mr-2 inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground/70 hover:bg-surface-2"><ArrowLeft className="h-3.5 w-3.5" /> Voltar</button>
              <Folder className="h-5 w-5 text-primary" /><h2 className="font-display text-lg font-bold">Meus Cadernos</h2>
            </div>
          </div>
          <div className="mb-5 flex flex-wrap items-center gap-2">
            <Chip active={pastaSelecionada === null} onClick={() => setPastaSelecionada(null)}>Todas as pastas</Chip>
            <Chip active={pastaSelecionada === "sem-pasta"} onClick={() => setPastaSelecionada("sem-pasta")}>Sem pasta</Chip>
            {pastas.map(p => (
              <div key={p.id} className="relative group">
                <Chip active={pastaSelecionada === p.id} onClick={() => setPastaSelecionada(p.id)}><Folder className="h-3 w-3 mr-1" /> {p.name}</Chip>
                <div className="absolute -top-2 -right-2 opacity-0 group-hover:opacity-100 transition-opacity flex gap-0.5 bg-surface border border-border rounded-full p-0.5 shadow-sm">
                  <button onClick={(e) => { e.stopPropagation(); setModalEditarPasta(p); }} className="p-1 hover:text-primary rounded-full" title="Renomear"><Pencil className="h-3 w-3" /></button>
                  <button onClick={(e) => handleExcluirPasta(e, p)} className="p-1 hover:text-accent rounded-full" title="Excluir"><Trash2 className="h-3 w-3" /></button>
                </div>
              </div>
            ))}
            <button onClick={() => setModalNovaPasta(true)} className="inline-flex items-center gap-1 rounded-full border border-dashed border-border px-3 py-1.5 text-xs font-medium text-foreground/60 hover:border-primary hover:text-primary"><Plus className="h-3 w-3" /> Nova pasta</button>
          </div>
          {cadernosFiltrados.length === 0 ? (
            <div className="grid place-items-center rounded-2xl border border-dashed border-border/80 bg-surface/25 p-12 text-center">
              <FolderOpen className="h-10 w-10 text-foreground/20" /><h3 className="mt-3 font-display text-sm font-semibold">Nenhum caderno</h3>
              <p className="mt-1 max-w-xs text-xs text-foreground/45">Selecione questões na aba anterior e crie um caderno.</p>
            </div>
          ) : (
            <NotebookGrid>
              <NewNotebookCard onClick={() => setModalNovoCaderno(true)} />
              {cadernosFiltrados.map(c => {
                const pasta = pastas.find(p => p.id === c.pasta_id);
                return (
                  <NotebookCard
                    key={c.id}
                    title={c.nome}
                    questionCount={c.questoes_count || 0}
                    folderName={pasta?.name}
                    onOpen={() => setCadernoRevisando(c)}
                    onEdit={() => setCadernoAberto(c)}
                    onDelete={() => handleExcluirCaderno(c)}
                  />
                );
              })}
            </NotebookGrid>
          )}
        </div>
      ) : (
        <div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-primary" /><h2 className="font-display text-lg font-bold">Banco de Questões</h2>
              <span className="text-xs text-foreground/45">{facetas ? `${facetas.total} questões` : ""}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button onClick={() => setModalRelatorio(true)} className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground/70 hover:bg-surface-2 transition-colors">
                <BarChart3 className="h-4 w-4" /> Relatório
              </button>
              <button onClick={() => setViewMode("cadernos")} className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground/70 hover:bg-surface-2 transition-colors"><Folder className="h-4 w-4" /> Meus Cadernos</button>
            </div>
          </div>

          {!praticando.on && (
            <AvisoSemInternet
              className="mb-3"
              mensagem="Você está sem internet por enquanto. Filtrar e sortear questões novas precisa de conexão; assim que ela voltar, é só continuar."
            />
          )}

          <div className="mb-4 rf-card p-3 space-y-4">
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-foreground/40" />
                <input type="text" placeholder="Buscar no enunciado..." value={busca} onChange={(e) => setBusca(e.target.value)} className="w-full rounded-lg border border-border bg-surface pl-9 pr-3 py-2 text-sm text-foreground outline-none focus:border-primary placeholder:text-foreground/40" />
              </div>
              <button onClick={() => setModalFiltro(true)} className="inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium hover:border-primary transition-colors">
                <Filter className="h-4 w-4 text-primary" />
                {temEscolhas(escolhas)
                  ? <span className="text-primary truncate max-w-[200px]">{rotuloFiltro}</span>
                  : "Filtrar Questões"}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] uppercase tracking-wider text-foreground/45">Tipo:</span>
              <Chip active={fTipo === ""} onClick={() => setFTipo("")}>Todos</Chip>
              <Chip active={fTipo === "multipla_escolha"} onClick={() => setFTipo("multipla_escolha")}>Múltipla escolha</Chip>
              <Chip active={fTipo === "certo_errado"} onClick={() => setFTipo("certo_errado")}>Certo / Errado</Chip>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setOcultarFeitas(!ocultarFeitas)}
                disabled={feitasLoading}
                className={[
                  "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                  ocultarFeitas
                    ? "bg-primary text-primary-foreground"
                    : "border border-border bg-surface text-foreground/65 hover:bg-surface-2 disabled:opacity-50 disabled:cursor-not-allowed"
                ].join(" ")}
              >
                <CheckCircle2 className={["h-3 w-3", ocultarFeitas ? "text-primary-foreground" : "text-foreground/40"].join(" ")} />
                Ocultar questões já feitas
              </button>
              {feitasLoading && (
                <Loader2 className="h-3 w-3 animate-spin text-foreground/40" />
              )}
              {ocultarFeitas && questoesFeitasIds.size > 0 && ocultas > 0 && (
                <span className="text-xs text-foreground/45">
                  {ocultas} ocultas
                </span>
              )}
            </div>

            <hr className="border-border/60" />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <span className="text-foreground/55 font-medium">
                {totalFiltrado} de {totalBanco} questões encontradas
                {ocultarFeitas && questoesFeitasIds.size > 0 && ocultas > 0 && (
                  <span className="ml-2 text-foreground/45">({ocultas} ocultas)</span>
                )}
              </span>
              <div className="flex items-center gap-3">
                {totalFiltrado > 0 && (<button onClick={selecionarTodasFiltradas} className="text-primary hover:underline">Selecionar todas</button>)}
                {temFiltroAtivo && (<button onClick={limparFiltros} className="inline-flex items-center gap-1 text-foreground/55 hover:text-foreground"><X className="h-3 w-3" /> Limpar filtros</button>)}
              </div>
            </div>
          </div>

          {/* Segmented control: Lista / Praticar */}
          <div className="mb-4 flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-border bg-surface p-1">
              <button
                type="button"
                onClick={() => setPraticando({ on: false, start: 0 })}
                className={[
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                  !praticando.on
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-foreground/70 hover:text-foreground hover:bg-surface-2"
                ].join(" ")}
              >
                <FileText className="h-4 w-4" />
                <span className="hidden sm:inline">Lista</span>
              </button>
              <button
                type="button"
                onClick={() => totalFiltrado > 0 && iniciarPratica(0, 0)}
                disabled={totalFiltrado === 0 || carregandoPratica}
                className={[
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                  praticando.on
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-foreground/70 hover:text-foreground hover:bg-surface-2 disabled:opacity-40 disabled:cursor-not-allowed"
                ].join(" ")}
              >
                <Play className="h-4 w-4" />
                <span className="hidden sm:inline">Praticar</span>
              </button>
            </div>
            {!listaLoading && totalFiltrado === 0 && (
              <span className="text-xs text-foreground/45">Nenhuma questão no filtro para praticar</span>
            )}
          </div>

          {totalFiltrado > 0 && cadernos.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 p-2.5">
              <Shuffle className="h-4 w-4 text-primary" />
              <span className="text-xs font-medium text-foreground/70">Adicionar</span>
              <input type="number" min={1} max={totalFiltrado} value={qtdAdicionar} onChange={(e) => setQtdAdicionar(e.target.value)} disabled={adicionando} className="w-16 rounded border border-border bg-surface px-2 py-1 text-xs text-foreground outline-none focus:border-primary" />
              <span className="text-xs text-foreground/70">aleatórias ao caderno</span>
              <select value={cadernoDestino} onChange={(e) => setCadernoDestino(e.target.value)} disabled={adicionando} className="rounded border border-border bg-surface px-2 py-1 text-xs text-foreground outline-none focus:border-primary">
                <option value="">Escolha um caderno...</option>
                {cadernos.map(c => <option key={c.id} value={c.id}>{c.nome} ({c.questoes_count || 0})</option>)}
              </select>
              <button onClick={handleAdicionarAleatorias} disabled={adicionando || !cadernoDestino} className="ml-auto inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50">
                {adicionando ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />}
                Adicionar
              </button>
            </div>
          )}

          {selecionadas.size > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 p-2.5">
              <CheckCircle2 className="h-4 w-4 text-primary" />
              <span className="text-xs font-medium">{selecionadas.size} selecionada{selecionadas.size > 1 ? "s" : ""}</span>

              {cadernos.length > 0 && (
                <>
                  <select value={cadernoDestino} onChange={(e) => setCadernoDestino(e.target.value)} disabled={adicionando} className="ml-auto rounded border border-border bg-surface px-2 py-1 text-xs text-foreground outline-none focus:border-primary">
                    <option value="">Escolha um caderno...</option>
                    {cadernos.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                  </select>
                  <button onClick={handleAdicionarSelecionadas} disabled={adicionando || !cadernoDestino} className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50">
                    {adicionando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                    Adicionar selecionadas
                  </button>
                </>
              )}

              <button onClick={() => setModalNovoCaderno(true)} className={`${cadernos.length > 0 ? "" : "ml-auto "}inline-flex items-center gap-1.5 rounded-full border border-primary px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10`}>
                <Plus className="h-3.5 w-3.5" /> Criar caderno novo
              </button>
              <button onClick={() => setSelecionadas(new Set())} className="text-xs text-foreground/55 hover:text-foreground">Limpar</button>
            </div>
          )}

          {praticando.on ? (
            <BancoPlayerInline
              userId={user!.id}
              questoes={playlist}
              startIndex={praticando.start}
              estadoInicial={estadoRestaurado}
              onEstadoChange={(e) => { if (user?.id) gravarEstadoBanco(user.id, e); }}
              resumoFiltro={textoDoFiltroAtual}
              onSair={sairDaPratica}
            />
          ) : erroLista ? (
            <div className="rf-card p-6 text-center">
              <p className="text-sm text-accent">{erroLista}</p>
              <button onClick={() => setTentarListaDeNovo(n => n + 1)} className="mt-4 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground">Tentar novamente</button>
            </div>
          ) : listaLoading && !praticando.on ? (
            <div className="flex items-center justify-center min-h-[200px]"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
          ) : totalBanco === 0 ? (
            <div className="grid place-items-center rounded-2xl border border-dashed border-border/80 bg-surface/25 p-12 text-center">
              <BookOpen className="h-10 w-10 text-foreground/20" /><h3 className="mt-3 font-display text-sm font-semibold">Nenhuma questão no banco</h3>
              <p className="mt-1 max-w-xs text-xs text-foreground/45">Importe questões pelo teste do parser ou adicione manualmente.</p>
            </div>
          ) : totalFiltrado === 0 ? (
            <div className="grid place-items-center rounded-2xl border border-dashed border-border/80 bg-surface/25 p-8 text-center">
              <p className="text-xs text-foreground/45">Nenhuma questão encontrada com esses filtros.</p>
              {temFiltroAtivo && (<button onClick={limparFiltros} className="mt-3 text-xs text-primary hover:underline">Limpar filtros</button>)}
            </div>
          ) : (
            <>
              <div className="rf-card p-2 sm:p-3">
                <ul className="divide-y divide-border">
                  {questoesPagina.map((q) => (
                    <li key={q.id}>
                      <div
                        className="flex gap-3 py-3 cursor-pointer hover:bg-surface/30 transition-colors"
                        onClick={() => iniciarPratica((paginaAtual - 1) * itensPorPagina, questoesPagina.indexOf(q))}
                      >
                        <input
                          type="checkbox"
                          checked={selecionadas.has(q.id)}
                          onChange={(e) => { e.stopPropagation(); toggleSelecionada(q.id); }}
                          className="mt-1 h-4 w-4 shrink-0 accent-[var(--primary)]"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="mb-1 flex flex-wrap items-center gap-1.5">
                            <Badge>{q.banca}</Badge>
                            {q.ano && <Badge>{q.ano}</Badge>}
                            <Badge className="bg-primary/10 text-primary font-semibold">{q.disciplina}</Badge>
                            {q.assunto && <BadgeSoft>{q.assunto}</BadgeSoft>}
                            {q.subassunto && q.subassunto !== "Geral" && (<span className="text-[10px] text-foreground/40">› {q.subassunto}</span>)}
                            <Badge className={q.tipo_questao === "certo_errado" ? "bg-warning/15 text-warning" : "bg-primary/15 text-primary"}>{q.tipo_questao === "certo_errado" ? "C/E" : "Múltipla"}</Badge>
                          </div>
                          <p className="line-clamp-2 text-sm text-foreground/85">{stripHtml(q.enunciado)}</p>
                        </div>
                        <Play className="h-4 w-4 text-foreground/30 shrink-0 self-center" aria-hidden="true" />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              {totalPaginas > 1 && (
                <div className="mt-4 flex items-center justify-center gap-2">
                  <button onClick={() => setPaginaAtual(p => Math.max(1, p - 1))} disabled={paginaAtual === 1} className="rounded-full border border-border bg-surface px-4 py-2 text-xs font-medium hover:bg-surface-2 disabled:opacity-40">← Anterior</button>
                  <span className="text-xs text-foreground/60">Página {paginaAtual} de {totalPaginas} ({totalFiltrado} questões)</span>
                  <button onClick={() => setPaginaAtual(p => Math.min(totalPaginas, p + 1))} disabled={paginaAtual === totalPaginas} className="rounded-full border border-border bg-surface px-4 py-2 text-xs font-medium hover:bg-surface-2 disabled:opacity-40">Próxima →</button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {modalNovaPasta && user?.id && (<PastaModal userId={user.id} onClose={() => setModalNovaPasta(false)} onSuccess={() => { setModalNovaPasta(false); load(); }} />)}
      {modalEditarPasta && user?.id && (<PastaModal userId={user.id} pasta={modalEditarPasta} onClose={() => setModalEditarPasta(null)} onSuccess={() => { setModalEditarPasta(null); load(); }} />)}
      {modalNovoCaderno && user?.id && (
        <CadernoModal
          userId={user.id} pastas={pastas} questoesIds={Array.from(selecionadas)}
          onClose={() => setModalNovoCaderno(false)}
          onSuccess={() => { setModalNovoCaderno(false); setSelecionadas(new Set()); load(); toast.success("Caderno criado!"); }}
        />
      )}
      {modalEditarCaderno && user?.id && (<CadernoModal userId={user.id} pastas={pastas} caderno={modalEditarCaderno} onClose={() => setModalEditarCaderno(null)} onSuccess={() => { setModalEditarCaderno(null); load(); toast.success("Caderno atualizado!"); }} />)}
      {modalPraticar && user?.id && (<PlayerLivreModal userId={user.id} questoes={questoesPagina} onClose={() => { setModalPraticar(false); load(); }} />)}
      {cadernoAberto && user?.id && (<CadernoDetalhesModal caderno={cadernoAberto} userId={user.id} onClose={() => setCadernoAberto(null)} onUpdate={load} />)}
      {modalFiltro && (
        <FiltroBanco
          arvore={arvoreNova}
          opcoesCarregadas={facetas !== null}
          bancasDisponiveis={bancasDisponiveis}
          anosDisponiveis={anosDisponiveis}
          inicial={escolhas}
          contexto={{ tipo: fTipo, busca: buscaDebounced, excluirIds }}
          onAplicar={setEscolhas}
          onPraticar={praticarDoFiltro}
          onClose={() => setModalFiltro(false)}
          geracao={{
            pastas,
            nomesExistentes: cadernos.map((c) => c.nome),
            serie,
            onMudarSerie: setSerie,
            misto,
            onMudarMisto: setMisto,
            onCriar: criarDoFiltro,
          }}
        />
      )}
      {modalRelatorio && user?.id && (
        <RelatorioDesempenhoModal userId={user.id} onClose={() => setModalRelatorio(false)} />
      )}
      {cadernoRevisando && user?.id && (
        <CadernoRevisao
          caderno={cadernoRevisando}
          userId={user.id}
          onClose={() => setCadernoRevisando(null)}
          onUpdate={load}
        />
      )}
    </>
  );
}

// ==========================================
// COMPONENTES AUXILIARES (PastaModal, CadernoModal, Chip, Badge, BadgeSoft)
// ==========================================

function PastaModal({ userId, pasta, onClose, onSuccess }: { userId: string; pasta?: PastaCaderno; onClose: () => void; onSuccess: () => void }) {
  const [nome, setNome] = useState(pasta?.name || "");
  const [salvando, setSalvando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handleSalvar = async () => {
    if (!nome.trim()) return;
    setSalvando(true); setError(null);
    const res = pasta ? await atualizarPasta(userId, pasta.id, nome) : await criarPastaCaderno(userId, nome);
    setSalvando(false);
    if (res.success) onSuccess(); else setError(res.error || "Erro ao salvar");
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-6 shadow-elevated">
        <div className="flex items-center justify-between mb-4"><h3 className="text-lg font-semibold text-foreground">{pasta ? "Renomear Pasta" : "Nova Pasta"}</h3><button onClick={onClose} className="text-foreground/50 hover:text-foreground"><X className="h-5 w-5" /></button></div>
        <label className="text-sm font-medium text-foreground/70">Nome da pasta *</label>
        <input type="text" value={nome} onChange={(e) => setNome(e.target.value)} disabled={salvando} autoFocus onKeyDown={(e) => e.key === "Enter" && handleSalvar()} className="w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none focus:border-primary mt-1" />
        {error && <div className="mt-3 rounded-lg border border-accent/20 bg-accent/10 p-3 text-xs text-accent">{error}</div>}
        <div className="mt-5 flex gap-2"><button onClick={onClose} disabled={salvando} className="flex-1 rounded-full border border-border bg-background py-2.5 text-sm font-medium hover:bg-surface-2">Cancelar</button><button onClick={handleSalvar} disabled={salvando || !nome.trim()} className="flex-1 rounded-full bg-primary py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50">{salvando ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : "Salvar"}</button></div>
      </div>
    </div>
  );
}

function CadernoModal({ userId, pastas, questoesIds, caderno, onClose, onSuccess }: { userId: string; pastas: PastaCaderno[]; questoesIds?: string[]; caderno?: Caderno; onClose: () => void; onSuccess: () => void }) {
  const [nome, setNome] = useState(caderno?.nome || "");
  const [pastaId, setPastaId] = useState<string>(caderno?.pasta_id || "sem-pasta");
  const [salvando, setSalvando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSalvar = async () => {
    if (!nome.trim()) return;
    setSalvando(true); setError(null);
    try {
      if (caderno) {
        const res = await atualizarCaderno(userId, caderno.id, { nome, pasta_id: pastaId });
        if (res.success) onSuccess(); else setError(res.error || "Erro ao salvar");
      } else {
        if (!questoesIds || questoesIds.length === 0) { setError("Nenhuma questão selecionada."); setSalvando(false); return; }
        const res = await criarCaderno(userId, nome, pastaId, questoesIds);
        if (res.success) onSuccess(); else setError(res.error || "Erro ao salvar");
      }
    } catch (e: any) { setError(e.message || "Erro inesperado."); }
    finally { setSalvando(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-elevated">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-foreground">{caderno ? "Editar Caderno" : "Novo Caderno"}</h3>
          <button onClick={onClose} className="text-foreground/50 hover:text-foreground"><X className="h-5 w-5" /></button>
        </div>
        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium text-foreground/70">Nome do caderno *</label>
            <input type="text" value={nome} onChange={(e) => setNome(e.target.value)} disabled={salvando} autoFocus className="w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none focus:border-primary mt-1" />
          </div>
          <div>
            <label className="text-sm font-medium text-foreground/70">Pasta de destino</label>
            <select value={pastaId} onChange={(e) => setPastaId(e.target.value)} disabled={salvando} className="w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none focus:border-primary mt-1">
              <option value="sem-pasta">Sem pasta</option>
              {pastas.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          {!caderno && questoesIds && (<div className="rounded-lg bg-muted p-3 text-xs text-foreground/70">{questoesIds.length} questões selecionadas.</div>)}
          {error && <div className="rounded-lg border border-accent/20 bg-accent/10 p-3 text-xs text-accent">{error}</div>}
        </div>
        <div className="mt-5 flex gap-2">
          <button onClick={onClose} disabled={salvando} className="flex-1 rounded-full border border-border bg-background py-2.5 text-sm font-medium hover:bg-surface-2">Cancelar</button>
          <button onClick={handleSalvar} disabled={salvando || !nome.trim()} className="flex-1 rounded-full bg-primary py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50">
            {salvando ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : "Salvar"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) { return <button type="button" onClick={onClick} className={["inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium transition-colors", active ? "bg-primary text-primary-foreground" : "border border-border bg-surface text-foreground/65 hover:bg-surface-2"].join(" ")}>{children}</button>; }
function Badge({ children, className }: { children: React.ReactNode; className?: string }) { return <span className={["inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-medium", className || "bg-muted text-foreground/65"].join(" ")}>{children}</span>; }
function BadgeSoft({ children }: { children: React.ReactNode }) { return <span className="inline-flex shrink-0 items-center rounded-full border border-border px-1.5 py-0.5 text-[10px] font-medium text-foreground/55">{children}</span>; }