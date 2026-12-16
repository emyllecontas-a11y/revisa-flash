// src/components/aulas-redesign/AulasDataContext.tsx
//
// Guarda TUDO que as 3 telas novas de Aulas compartilham (lista de aulas, "estudei",
// favoritas, progresso do vídeo, vídeos offline, reordenar). Os dados são carregados
// UMA vez e ficam disponíveis enquanto o usuário navega entre as telas.
//
// Mesma lógica do antigo AulasPage.tsx (mesmas chaves de localStorage, mesmo serviço),
// só reorganizada para servir às 3 telas.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type ReactNode,
  type SetStateAction,
} from "react";
import {
  getAulasDoUsuario,
  atualizarOrdemAula,
  getAulasCacheInfo,
} from "@/services/aulaService";
import {
  buscarEstadosRemotos,
  enviarEstados,
  gravarMeta,
  gravarSujos,
  lerMeta,
  lerSujos,
  mesclarEstados,
  montarEstadosLocais,
} from "@/services/aulaEstadoService";
import {
  getOfflineAulaIds,
  subscribeToDownloads,
  type DownloadState,
  type DownloadPhase,
} from "@/services/videoOfflineService";
import { useAppUser } from "@/contexts/UserContext";
import { useToast } from "@/hooks/useToast";
import { useIsAppAdmin } from "@/hooks/useIsAppAdmin";
import {
  formatarAula,
  construirArvore,
  achatarArvore,
  type AssuntoNode,
  type AulaItem,
} from "../aulas/aulasArvore";
import type { AulaTone } from "../aulas/aulas-data";

// Intervalo mínimo entre gravações do progresso do vídeo no localStorage.
const INTERVALO_GRAVACAO_PROGRESSO_MS = 5000;
const SETE_DIAS_MS = 7 * 24 * 60 * 60 * 1000;
// Sincronização com o Supabase ("Estudei", favoritas e progresso do vídeo).
const ESPERA_ENVIO_MS = 2000; // junta várias mudanças seguidas em um só envio
const INTERVALO_ENVIO_PROGRESSO_MS = 30000; // progresso do vídeo sobe no máximo a cada 30 s
const INTERVALO_RESINCRONIZAR_MS = 2 * 60 * 1000;
const TONES: AulaTone[] = ["laranja", "rosa", "menta", "lavanda"];

/** Transforma "Direito Previdenciário" em "direito-previdenciario" (usado na URL). */
export function slugDisciplina(nome: string): string {
  const slug = (nome || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "geral";
}

/** Cor da disciplina: sempre a mesma para o mesmo nome. */
function toneDaDisciplina(nome: string): AulaTone {
  let soma = 0;
  for (let i = 0; i < nome.length; i++) soma = (soma + nome.charCodeAt(i) * (i + 1)) % 997;
  return TONES[soma % TONES.length];
}

/** Aula criada nos últimos 7 dias. */
export function aulaEhNova(createdAt: string): boolean {
  const t = Date.parse(createdAt);
  return !Number.isNaN(t) && Date.now() - t < SETE_DIAS_MS;
}

export interface DisciplinaResumo {
  slug: string;
  nome: string;
  tone: AulaTone;
  assuntos: AssuntoNode<AulaItem>[];
  aulas: AulaItem[]; // na ordem em que aparecem na tela
  totalAulas: number;
  totalConcluidas: number;
  progresso: number; // 0 a 100
}

/** Lista de reprodução ativa: nome + ids das aulas, na ordem em que vão tocar. */
export interface Playlist {
  nome: string;
  ids: string[];
}

interface AulasDataValue {
  loading: boolean;
  isOnline: boolean;
  isFromCache: boolean;
  cacheSavedAt: string | null;
  /** Administrador pode reordenar as aulas (a ordem vale para todos os usuários). */
  isAdmin: boolean;
  disciplinas: DisciplinaResumo[];
  totalAulas: number;
  getDisciplina: (slug: string | undefined) => DisciplinaResumo | undefined;
  offlineAulaIds: Set<string>;
  setOfflineAulaIds: Dispatch<SetStateAction<Set<string>>>;
  downloadProgress: Record<string, DownloadState>;
  tempos: Record<string, { current: number; total: number }>;
  toggleConcluida: (id: string) => void;
  /** Marca como "Estudei" (nunca desmarca). Usada quando o vídeo termina. */
  marcarConcluida: (id: string) => void;
  playlist: Playlist | null;
  iniciarPlaylist: (playlist: Playlist) => void;
  encerrarPlaylist: () => void;
  toggleFavorita: (id: string) => void;
  handleTimeUpdate: (id: string, current: number, total: number) => void;
  gravarProgressoAgora: (id: string) => void;
  handleMover: (aula: AulaItem, grupo: AulaItem[], direcao: -1 | 1) => Promise<void>;
  /** Id da aula aberta agora (a tela da aula preenche; serve para o aviso de download concluído). */
  aulaAtivaRef: MutableRefObject<string | null>;
  videosOfflineAberto: boolean;
  setVideosOfflineAberto: (aberto: boolean) => void;
}

const AulasDataContext = createContext<AulasDataValue | null>(null);

export function useAulasData(): AulasDataValue {
  const ctx = useContext(AulasDataContext);
  if (!ctx) throw new Error("useAulasData precisa estar dentro de <AulasDataProvider>");
  return ctx;
}

function lerJson<T>(chave: string, padrao: T): T {
  try {
    const bruto = localStorage.getItem(chave);
    return bruto ? (JSON.parse(bruto) as T) : padrao;
  } catch {
    return padrao;
  }
}

export function AulasDataProvider({ children }: { children: ReactNode }) {
  const { user } = useAppUser();
  const toast = useToast();
  const isAdmin = useIsAppAdmin();
  const toastRef = useRef(toast);
  toastRef.current = toast;

  const [aulasRaw, setAulasRaw] = useState<ReturnType<typeof formatarAula>[]>([]);
  const [loading, setLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(true);
  const [isFromCache, setIsFromCache] = useState(false);
  const [cacheSavedAt, setCacheSavedAt] = useState<string | null>(null);

  // Mesmas chaves do AulasPage antigo: quem já marcou "concluída" não perde nada.
  const storageKeyConcluidas = `unavox_aulas_concluidas_${user?.id || "anon"}`;
  const storageKeyFavoritas = `unavox_aulas_favoritas_${user?.id || "anon"}`;
  const storageKeyProgresso = `unavox_aulas_progresso_${user?.id || "anon"}`;

  const storageKeyPlaylist = `unavox_aulas_playlist_${user?.id || "anon"}`;

  const [playlist, setPlaylist] = useState<Playlist | null>(null);
  const [concluidas, setConcluidas] = useState<Record<string, boolean>>({});
  const [favoritas, setFavoritas] = useState<Record<string, boolean>>({});
  const [tempos, setTempos] = useState<Record<string, { current: number; total: number }>>({});
  const ultimoProgressoWriteRef = useRef(0);

  const [offlineAulaIds, setOfflineAulaIds] = useState<Set<string>>(new Set());
  const [downloadProgress, setDownloadProgress] = useState<Record<string, DownloadState>>({});
  const [videosOfflineAberto, setVideosOfflineAberto] = useState(false);

  const aulaAtivaRef = useRef<string | null>(null);
  const ultimaFaseRef = useRef<Map<string, DownloadPhase>>(new Map());

  // Lê "concluídas", favoritas e progresso salvos neste aparelho.
  useEffect(() => {
    setConcluidas(lerJson(storageKeyConcluidas, {}));
    setFavoritas(lerJson(storageKeyFavoritas, {}));
    setTempos(lerJson(storageKeyProgresso, {}));
  }, [storageKeyConcluidas, storageKeyFavoritas, storageKeyProgresso]);

  // Lista de reprodução fica só nesta aba (sessionStorage): sobrevive ao F5, some ao fechar a aba.
  useEffect(() => {
    try {
      const bruto = sessionStorage.getItem(storageKeyPlaylist);
      const lida = bruto ? JSON.parse(bruto) : null;
      const valida =
        lida && typeof lida.nome === "string" && Array.isArray(lida.ids) && lida.ids.every((i: unknown) => typeof i === "string");
      setPlaylist(valida ? (lida as Playlist) : null);
    } catch {
      setPlaylist(null);
    }
  }, [storageKeyPlaylist]);

  // IDs de aulas com vídeo baixado.
  useEffect(() => {
    getOfflineAulaIds().then(setOfflineAulaIds);
  }, []);

  // Acompanha o progresso dos downloads.
  useEffect(() => {
    const unsubscribe = subscribeToDownloads((states) => {
      const progress: Record<string, DownloadState> = {};
      states.forEach((state, aulaId) => {
        progress[aulaId] = state;
      });
      setDownloadProgress(progress);
      setOfflineAulaIds((prev) => {
        let changed = false;
        const next = new Set(prev);
        states.forEach((state, aulaId) => {
          if (state.phase === "complete" && !next.has(aulaId)) {
            next.add(aulaId);
            changed = true;
          } else if ((state.phase === "idle" || state.phase === "error") && next.has(aulaId)) {
            next.delete(aulaId);
            changed = true;
          }
        });
        return changed ? next : prev;
      });
      states.forEach((state, aulaId) => {
        const anterior = ultimaFaseRef.current.get(aulaId);
        ultimaFaseRef.current.set(aulaId, state.phase);
        if (anterior && anterior !== "complete" && state.phase === "complete") {
          if (aulaId === aulaAtivaRef.current) {
            toastRef.current.success(
              "Vídeo salvo. Ele será usado offline na próxima vez que você abrir esta aula.",
            );
          }
        }
      });
    });
    return unsubscribe;
  }, []);

  // Busca no Supabase (ou no cache offline) e formata.
  const recarregar = useCallback(async () => {
    if (!user?.id) return;
    const data = await getAulasDoUsuario(user.id);
    setAulasRaw(data.map(formatarAula));
    const info = getAulasCacheInfo(user.id);
    setIsFromCache(info.isFromCache);
    setCacheSavedAt(info.savedAt);
    setLoading(false);
  }, [user?.id]);

  useEffect(() => {
    recarregar();
  }, [recarregar]);

  // Conexão: ao voltar a internet, recarrega a lista.
  useEffect(() => {
    const online = () => {
      setIsOnline(true);
      if (user?.id) recarregar();
    };
    const offline = () => setIsOnline(false);
    setIsOnline(navigator.onLine);
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
    };
  }, [user?.id, recarregar]);

  // ------------------------------------------------------------
  // SINCRONIZAÇÃO COM O SUPABASE (tabela aula_estado)
  // O navegador continua sendo gravado na hora; o Supabase guarda a cópia segura.
  // ------------------------------------------------------------
  const temposRef = useRef(tempos);
  temposRef.current = tempos;

  const envioTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const enviandoRef = useRef(false);
  const ultimaSincRef = useRef(0);
  const ultimoEnvioProgressoRef = useRef(0);

  /** Estado de todas as aulas como está agora no navegador. */
  const lerEstadosLocais = useCallback(
    (uid: string) =>
      montarEstadosLocais(
        lerJson<Record<string, boolean>>(storageKeyConcluidas, {}),
        lerJson<Record<string, boolean>>(storageKeyFavoritas, {}),
        { ...lerJson<Record<string, { current: number; total: number }>>(storageKeyProgresso, {}), ...temposRef.current },
        lerMeta(uid),
      ),
    [storageKeyConcluidas, storageKeyFavoritas, storageKeyProgresso],
  );

  /** Envia ao Supabase as aulas alteradas que ainda não subiram. Falhou? Fica na fila e tenta de novo. */
  const enviarPendentes = useCallback(async () => {
    const uid = user?.id;
    if (!uid || enviandoRef.current) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    const sujos = lerSujos(uid);
    if (sujos.length === 0) return;

    enviandoRef.current = true;
    try {
      const metaAntes = lerMeta(uid);
      const locais = lerEstadosLocais(uid);
      const itens = sujos.filter((id) => locais[id]).map((id) => ({ id, estado: locais[id] }));
      await enviarEstados(uid, itens);

      // Só tira da fila o que NÃO mudou durante o envio (se mudou, sobe de novo na próxima).
      const enviados = new Set(itens.map((i) => i.id));
      const metaDepois = lerMeta(uid);
      gravarSujos(
        uid,
        lerSujos(uid).filter(
          (id) => enviados.has(id) && (metaDepois[id] || "") !== (metaAntes[id] || ""),
        ),
      );
    } catch (e) {
      console.warn("[Aulas] Não consegui salvar 'Estudei'/favoritas no Supabase agora; tento de novo depois.", e);
    } finally {
      enviandoRef.current = false;
    }
  }, [user?.id, lerEstadosLocais]);

  const agendarEnvio = useCallback(
    (esperaMs: number) => {
      if (envioTimerRef.current) clearTimeout(envioTimerRef.current);
      envioTimerRef.current = setTimeout(() => {
        envioTimerRef.current = null;
        void enviarPendentes();
      }, esperaMs);
    },
    [enviarPendentes],
  );

  /** Registra que esta aula mudou (data + fila de envio) e agenda o envio. */
  const marcarAlterada = useCallback(
    (id: string, esperaMs: number = ESPERA_ENVIO_MS) => {
      const uid = user?.id;
      if (!uid) return;
      const meta = lerMeta(uid);
      meta[id] = new Date().toISOString();
      gravarMeta(uid, meta);
      gravarSujos(uid, [...lerSujos(uid), id]);
      agendarEnvio(esperaMs);
    },
    [user?.id, agendarEnvio],
  );

  /** Baixa o que está no Supabase, junta com o navegador (vale o mais recente) e sobe o que faltar. */
  const sincronizar = useCallback(async () => {
    const uid = user?.id;
    if (!uid) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    ultimaSincRef.current = Date.now();
    try {
      const remoto = await buscarEstadosRemotos(uid);
      const agora = new Date().toISOString();
      const { estados, aplicarLocal, enviar } = mesclarEstados(lerEstadosLocais(uid), remoto, agora);

      // Datas finais das aulas que mudaram de lado
      const meta = lerMeta(uid);
      [...aplicarLocal, ...enviar].forEach((id) => {
        meta[id] = estados[id].updated_at;
      });
      gravarMeta(uid, meta);

      if (aplicarLocal.length > 0) {
        const novasConcluidas: Record<string, boolean> = {};
        const novasFavoritas: Record<string, boolean> = {};
        const novosTempos: Record<string, { current: number; total: number }> = {};
        aplicarLocal.forEach((id) => {
          const e = estados[id];
          novasConcluidas[id] = e.concluida;
          novasFavoritas[id] = e.favorita;
          novosTempos[id] = { current: e.atual, total: e.total };
        });
        setConcluidas((prev) => {
          const updated = { ...prev, ...novasConcluidas };
          try { localStorage.setItem(storageKeyConcluidas, JSON.stringify(updated)); } catch { /* ignora */ }
          return updated;
        });
        setFavoritas((prev) => {
          const updated = { ...prev, ...novasFavoritas };
          try { localStorage.setItem(storageKeyFavoritas, JSON.stringify(updated)); } catch { /* ignora */ }
          return updated;
        });
        setTempos((prev) => {
          const updated = { ...prev, ...novosTempos };
          try { localStorage.setItem(storageKeyProgresso, JSON.stringify(updated)); } catch { /* ignora */ }
          return updated;
        });
      }

      if (enviar.length > 0) gravarSujos(uid, [...lerSujos(uid), ...enviar]);
      await enviarPendentes();
    } catch (e) {
      console.warn("[Aulas] Não consegui sincronizar 'Estudei'/favoritas com o Supabase agora.", e);
    }
  }, [user?.id, lerEstadosLocais, enviarPendentes, storageKeyConcluidas, storageKeyFavoritas, storageKeyProgresso]);

  // Ao abrir (e ao trocar de usuário): sincroniza.
  useEffect(() => {
    void sincronizar();
  }, [sincronizar]);

  // Internet voltou / voltou para a aba: sincroniza; saiu da aba: envia o que estiver pendente.
  useEffect(() => {
    const aoVoltarInternet = () => void sincronizar();
    const aoMudarVisibilidade = () => {
      if (document.visibilityState === "hidden") {
        void enviarPendentes();
      } else if (Date.now() - ultimaSincRef.current > INTERVALO_RESINCRONIZAR_MS) {
        void sincronizar();
      }
    };
    window.addEventListener("online", aoVoltarInternet);
    document.addEventListener("visibilitychange", aoMudarVisibilidade);
    return () => {
      window.removeEventListener("online", aoVoltarInternet);
      document.removeEventListener("visibilitychange", aoMudarVisibilidade);
      if (envioTimerRef.current) {
        clearTimeout(envioTimerRef.current);
        envioTimerRef.current = null;
      }
      void enviarPendentes(); // ao sair da tela de Aulas, não deixa nada para trás
    };
  }, [sincronizar, enviarPendentes]);

  const toggleConcluida = useCallback(
    (id: string) => {
      setConcluidas((prev) => {
        const updated = { ...prev, [id]: !prev[id] };
        try {
          localStorage.setItem(storageKeyConcluidas, JSON.stringify(updated));
        } catch {
          /* localStorage indisponível: ignora */
        }
        return updated;
      });
      marcarAlterada(id);
    },
    [storageKeyConcluidas, marcarAlterada],
  );

  const marcarConcluida = useCallback(
    (id: string) => {
      setConcluidas((prev) => {
        if (prev[id]) return prev;
        const updated = { ...prev, [id]: true };
        try {
          localStorage.setItem(storageKeyConcluidas, JSON.stringify(updated));
        } catch {
          /* localStorage indisponível: ignora */
        }
        return updated;
      });
      marcarAlterada(id);
    },
    [storageKeyConcluidas, marcarAlterada],
  );

  const iniciarPlaylist = useCallback(
    (nova: Playlist) => {
      setPlaylist(nova);
      try {
        sessionStorage.setItem(storageKeyPlaylist, JSON.stringify(nova));
      } catch {
        /* ignora */
      }
    },
    [storageKeyPlaylist],
  );

  const encerrarPlaylist = useCallback(() => {
    setPlaylist(null);
    try {
      sessionStorage.removeItem(storageKeyPlaylist);
    } catch {
      /* ignora */
    }
  }, [storageKeyPlaylist]);

  const toggleFavorita = useCallback(
    (id: string) => {
      setFavoritas((prev) => {
        const updated = { ...prev, [id]: !prev[id] };
        try {
          localStorage.setItem(storageKeyFavoritas, JSON.stringify(updated));
        } catch {
          /* ignora */
        }
        return updated;
      });
      marcarAlterada(id);
    },
    [storageKeyFavoritas, marcarAlterada],
  );

  const handleTimeUpdate = useCallback(
    (id: string, current: number, total: number) => {
      // Progresso do vídeo sobe ao Supabase no máximo a cada 30 s (ao pausar/sair sobe na hora).
      const agora = Date.now();
      if (total > 0 && agora - ultimoEnvioProgressoRef.current >= INTERVALO_ENVIO_PROGRESSO_MS) {
        ultimoEnvioProgressoRef.current = agora;
        marcarAlterada(id);
      }
      setTempos((prev) => {
        const next = { ...prev, [id]: { current, total } };
        // Grava no máximo uma vez a cada 5 s (evita I/O a cada frame).
        const agora = Date.now();
        if (agora - ultimoProgressoWriteRef.current >= INTERVALO_GRAVACAO_PROGRESSO_MS) {
          ultimoProgressoWriteRef.current = agora;
          try {
            localStorage.setItem(storageKeyProgresso, JSON.stringify(next));
          } catch {
            /* ignora */
          }
        }
        return next;
      });
    },
    [storageKeyProgresso, marcarAlterada],
  );

  // Grava o progresso na hora (ao pausar e ao sair da aula).
  const gravarProgressoAgora = useCallback(
    (id: string) => {
      const registro = temposRef.current[id];
      if (!registro) return;
      try {
        const atual = JSON.parse(localStorage.getItem(storageKeyProgresso) || "{}");
        localStorage.setItem(storageKeyProgresso, JSON.stringify({ ...atual, [id]: registro }));
      } catch {
        /* ignora */
      }
      ultimoProgressoWriteRef.current = Date.now();
      if (registro.total > 0) marcarAlterada(id, 500); // pausou/saiu: sobe quase na hora
    },
    [storageKeyProgresso, marcarAlterada],
  );

  // Troca a ordem com a aula vizinha do MESMO grupo (mesmo assunto + mesmo subassunto).
  const handleMover = useCallback(
    async (aula: AulaItem, grupo: AulaItem[], direcao: -1 | 1) => {
      // A ordem é a mesma para todos os usuários: só administrador pode mudar.
      if (!user?.id || !isAdmin) return;
      const posicao = grupo.findIndex((item) => item.id === aula.id);
      const vizinho = grupo[posicao + direcao];
      if (posicao < 0 || !vizinho) return;

      if (aula.ordem === vizinho.ordem) {
        // Empate herdado de dados antigos: renumera o grupo inteiro.
        const reordenado = [...grupo];
        reordenado.splice(posicao, 1);
        reordenado.splice(posicao + direcao, 0, aula);
        for (let i = 0; i < reordenado.length; i++) {
          const novaOrdem = i + 1;
          if (reordenado[i].ordem !== novaOrdem) {
            await atualizarOrdemAula(reordenado[i].id, novaOrdem);
          }
        }
      } else {
        await atualizarOrdemAula(aula.id, vizinho.ordem);
        await atualizarOrdemAula(vizinho.id, aula.ordem);
      }
      await recarregar();
    },
    [user?.id, isAdmin, recarregar],
  );

  // Junta as aulas do banco com o estado local (concluída, favorita, progresso).
  const aulas = useMemo<AulaItem[]>(
    () =>
      aulasRaw.map((a) => {
        const isConcluida = !!concluidas[a.id];
        const progresso = isConcluida
          ? 100
          : tempos[a.id]?.total
            ? Math.round((tempos[a.id].current / tempos[a.id].total) * 100)
            : 0;
        return {
          ...a,
          concluida: isConcluida,
          favorita: !!favoritas[a.id],
          progresso: Math.min(100, Math.max(0, progresso)),
        };
      }),
    [aulasRaw, concluidas, favoritas, tempos],
  );

  const disciplinas = useMemo<DisciplinaResumo[]>(() => {
    const arvore = construirArvore(aulas);
    const usados = new Set<string>();
    return arvore.map((d) => {
      // Nomes que gerariam o mesmo endereço ganham um sufixo, para nunca se misturarem.
      let slug = slugDisciplina(d.nome);
      let n = 2;
      while (usados.has(slug)) slug = `${slugDisciplina(d.nome)}-${n++}`;
      usados.add(slug);

      const lista = achatarArvore([d]);
      const totalConcluidas = lista.filter((a) => a.concluida).length;
      return {
        slug,
        nome: d.nome,
        tone: toneDaDisciplina(d.nome),
        assuntos: d.assuntos,
        aulas: lista,
        totalAulas: lista.length,
        totalConcluidas,
        progresso: Math.round((totalConcluidas / Math.max(lista.length, 1)) * 100),
      };
    });
  }, [aulas]);

  const getDisciplina = useCallback(
    (slug: string | undefined) => disciplinas.find((d) => d.slug === slug),
    [disciplinas],
  );

  const value: AulasDataValue = {
    loading,
    isOnline,
    isFromCache,
    cacheSavedAt,
    isAdmin,
    disciplinas,
    totalAulas: aulas.length,
    getDisciplina,
    offlineAulaIds,
    setOfflineAulaIds,
    downloadProgress,
    tempos,
    toggleConcluida,
    marcarConcluida,
    playlist,
    iniciarPlaylist,
    encerrarPlaylist,
    toggleFavorita,
    handleTimeUpdate,
    gravarProgressoAgora,
    handleMover,
    aulaAtivaRef,
    videosOfflineAberto,
    setVideosOfflineAberto,
  };

  return <AulasDataContext.Provider value={value}>{children}</AulasDataContext.Provider>;
}
