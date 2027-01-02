// src/components/app-shell.tsx
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useState, useEffect, useCallback, useRef } from "react";
import {
  Home, BookOpen, Calendar, AlertTriangle, Layers, FileText, Settings,
  Flame, LogOut, ChevronRight, User, RefreshCw, Loader2, Timer, MoreHorizontal, X, Users, Video,
  PanelLeftClose, PanelLeftOpen
} from "lucide-react";
import type { ReactNode } from "react";
import { useAppUser } from "@/contexts/UserContext";
import { useFlashcardContext } from "@/contexts/FlashcardContext";
import { useClerk } from "@clerk/react";
import { getSupabaseWithToken } from "@/lib/supabaseClient";
import { limparCacheAulas } from "@/services/aulaService";
import { useStudy } from "@/contexts/StudyContext";
import { UnaVoxLogo } from "@/components/UnaVoxLogo";
import { syncWithSupabase, readLastSync } from "@/lib/db";
import { processPendingOperations } from "@/services/queueService";
import { generateWeeklyErrorNotebookIfNeeded } from "@/services/weeklyErrorNotebookService";
import { useErrors } from '@/contexts/ErrorContext';
import { Toaster } from "@/components/ui/sonner";
import { useConfirm } from "@/components/ConfirmDialog";
import { useToast } from "@/hooks/useToast";
import { useComunidadeBadge } from "@/hooks/useComunidadeBadge";
import { useSincronizarAtalhosMesa } from "@/hooks/useSincronizarAtalhosMesa";
import { useSincronizarQuestoes } from "@/hooks/useSincronizarQuestoes";
import { NotificacoesBell } from "@/components/NotificacoesBell";
import { BotaoAssistente } from "@/components/assistente/BotaoAssistente";
import { BotaoAnotacaoRapida } from "@/components/cerebro/BotaoAnotacaoRapida";
import { useAnotacaoRapida } from "@/contexts/AnotacaoRapidaContext";
import { useAssistente } from "@/contexts/AssistenteContext";
import { useSaidaDaConta } from "@/components/cerebro/useSaidaDaConta";
import { UserAvatar } from "@/components/ui/UserAvatar"; 
import { NewOnboarding } from "@/components/NewOnboarding";
import { GuidedTour } from "@/components/GuidedTour";
import { useAtividadeGlobal } from "@/hooks/useAtividadeGlobal";

// Guia de início com a Lumi (carrossel + tour) desligado temporariamente.
// Para voltar a mostrar, troque para true.
const MOSTRAR_GUIA_INICIAL: boolean = false;

function LoadingScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="text-center">
        <UnaVoxLogo variant="completa" className="h-16 w-auto mx-auto animate-pulse" />
        <p className="mt-4 text-sm font-medium text-foreground/70">Carregando Una Vox...</p>
        <p className="mt-1 text-xs text-foreground/40">Preparando seus dados</p>
      </div>
    </div>
  );
}

const MAIN_ROTAS = [
  { to: "/", label: "Início", icon: "home" },
  { to: "/conteudo", label: "Conteúdo", icon: "book" },
  { to: "/calendario", label: "Calendário", icon: "calendar" },
  { to: "/sessoes", label: "Sessões", icon: "timer" },
] as const;

const MAIS_ROTAS = [
  { to: "/aulas", label: "Aulas", icon: "video" },
  { to: "/erros", label: "Erros", icon: "alert" },
  { to: "/flashcards", label: "Flashcards", icon: "layers" },
  { to: "/simulados", label: "Questões", icon: "file-text" },
  { to: "/comunidade", label: "Comunidade", icon: "users" },
  { to: "/configuracoes", label: "Ajustes", icon: "settings" },
] as const;

// só no computador
const ROTA_CEREBRO = { to: "/cerebro", label: "Segundo Cérebro", icon: "file-text" } as const;

const TODAS_ROTAS = [...MAIN_ROTAS, ...MAIS_ROTAS];

const ICONS = {
  home: Home,
  book: BookOpen,
  calendar: Calendar,
  timer: Timer,
  alert: AlertTriangle,
  layers: Layers,
  "file-text": FileText,
  settings: Settings,
  users: Users,
  video: Video,
} as const;

type RouteIcon = keyof typeof ICONS;

export function AppShell(props: {
  children: ReactNode;
  title?: string;
  breadcrumb?: string;
}) {
  return (
    <>
      <AppShellInner {...props} />
      <Toaster position="top-right" closeButton theme="dark" />
    </>
  );
}

function AppShellInner({
  children,
  title,
  breadcrumb,
}: {
  children: ReactNode;
  title?: string;
  breadcrumb?: string;
}) {
  const location = useLocation();
  const pathname = location.pathname;
  const navigate = useNavigate();
  const { signOut } = useClerk();
  const toast = useToast();
  const confirmDialog = useConfirm();

  const { user, isLoaded } = useAppUser();
  const assistente = useAssistente();
  const anotacaoRapida = useAnotacaoRapida();
  const { prepararSaida, dialogoSaida } = useSaidaDaConta();
  // Teclas dos botões da mesa digitalizadora: valem em todos os aparelhos da conta
  useSincronizarAtalhosMesa(user?.id);
  // Favoritas e tamanho da letra das questões: valem em todos os aparelhos da conta
  useSincronizarQuestoes(user?.id);
  const { loading: flashcardsLoading, refreshFlashcards } = useFlashcardContext();
  const { refresh: refreshErrors } = useErrors();
  const { refresh: refreshStudy } = useStudy();
  const { count: comunidadeBadge } = useComunidadeBadge(user?.id);

  const [profileName, setProfileName] = useState<string>("Usuário");
  const [avatarFromSupabase, setAvatarFromSupabase] = useState<string | null>(null);
  const [avatarTipo, setAvatarTipo] = useState<string | null>(null);
  const [avatarId, setAvatarId] = useState<string | null>(null);

  const { sequencia: streak } = useAtividadeGlobal();
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(null);

  // 🔥 ESTADOS PARA OS TUTORIAIS
  const [showCarousel, setShowCarousel] = useState(false);
  const [showTour, setShowTour] = useState(false);
  const [isSidebarMinimized, setIsSidebarMinimized] = useState(() => {
    return localStorage.getItem('unavox_sidebar_minimized') === 'true';
  });

  const toggleSidebarMinimized = () => {
    setIsSidebarMinimized((prev) => {
      const next = !prev;
      localStorage.setItem('unavox_sidebar_minimized', String(next));
      return next;
    });
  };

  const syncTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // 🔧 Helper para obter "now" com suporte a ?fakeNow=... em DEV
  const getNow = () => {
    if (typeof import.meta !== 'undefined' && import.meta.env?.DEV) {
      const params = new URLSearchParams(window.location.search);
      const fakeNow = params.get('fakeNow');
      if (fakeNow) {
        const parsed = new Date(fakeNow);
        if (!isNaN(parsed.getTime())) {
          return parsed;
        }
      }
    }
    return new Date();
  };

  useEffect(() => {
    const loadProfile = async () => {
      if (!user?.id) return;
      try {
        const supabaseClient = await getSupabaseWithToken();
        const { data } = await supabaseClient
          .from('profiles')
          .select('name, avatar_url, avatar_tipo, avatar_id')
          .eq('id', user.id)
          .maybeSingle();
          
        if (data?.name) setProfileName(data.name);
        if (data?.avatar_url) setAvatarFromSupabase(data.avatar_url);
        if (data?.avatar_tipo) setAvatarTipo(data.avatar_tipo);
        if (data?.avatar_id) setAvatarId(data.avatar_id);
        
      } catch (error) {
        console.warn('Erro ao carregar perfil no AppShell:', error);
        const fallbackName = user?.fullName || user?.username || "Usuário";
        setProfileName(fallbackName);
      }
    };
    if (isLoaded) {
      loadProfile();
    }
  }, [user, isLoaded]);

  // 🔥 LÓGICA PARA ABRIR O CARROSSEL E O TOUR NO PRIMEIRO ACESSO
  useEffect(() => {
    if (!MOSTRAR_GUIA_INICIAL || !user?.id) return;
    const hasSeenTour = localStorage.getItem(`tour_completed_${user.id}`);
    if (hasSeenTour) return;

    const isTourActive = localStorage.getItem('tour_active') === 'true';

    if (isTourActive) {
      // Se o tour está no meio, ignora o carrossel e abre o holofote
      setShowCarousel(false);
      setShowTour(true);
    } else {
      // Se nunca viu, abre o carrossel primeiro
      setShowCarousel(true);
      setShowTour(false);
    }
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    const syncTime = readLastSync(user.id);
    if (syncTime && syncTime !== '1970-01-01T00:00:00Z') {
      const date = new Date(syncTime);
      setLastSyncTime(date.toLocaleTimeString());
    } else {
      setLastSyncTime(null);
    }
  }, [user?.id]);

  const performSync = useCallback(async (showFeedback: boolean = false) => {
    const userId = user?.id;
    if (!userId) return;
    if (isSyncing) return;

    setIsSyncing(true);
    try {
      await processPendingOperations();
      await syncWithSupabase(userId);
      refreshFlashcards();
      refreshErrors();
      refreshStudy();
      const ultimo = readLastSync(userId);
      if (ultimo && ultimo !== '1970-01-01T00:00:00Z') {
        setLastSyncTime(new Date(ultimo).toLocaleTimeString());
      }
      if (showFeedback) toast.success('Sincronização concluída');
    } catch (error) {
      console.error('❌ [AppShell] Erro na sincronização:', error);
      if (showFeedback) toast.error('Falha ao sincronizar');
    } finally {
      setIsSyncing(false);
    }

    // Após sync (mesmo se falhou), gerar caderno semanal de erros sobre dados locais
    if (userId) {
      try {
        const result = await generateWeeklyErrorNotebookIfNeeded(userId, getNow());
        if (result.created) {
          // Toast com ação para abrir o caderno
          toast.success(`Seu caderno de erros da semana está pronto (${result.count} questões)`, {
            action: {
              label: 'Abrir',
              onClick: () => {
                // Disparar evento para atualizar lista de cadernos
                window.dispatchEvent(new CustomEvent('cadernos-updated'));
                navigate('/simulados'); // Aba "Questões" onde está a lista de cadernos
              },
            },
          });
          // Disparar refresh da lista de cadernos
          window.dispatchEvent(new CustomEvent('cadernos-updated'));
        }
      } catch (err) {
        console.warn('⚠️ [AppShell] Erro ao gerar caderno semanal de erros:', err);
      }
    }
  }, [isSyncing, refreshFlashcards, refreshErrors, refreshStudy, toast, user?.id, navigate]);

  useEffect(() => {
    if (!isLoaded || flashcardsLoading) return;
    const initialSync = setTimeout(() => { performSync(); }, 2000);
    return () => clearTimeout(initialSync);
  }, [isLoaded, flashcardsLoading]);

  const performSyncRef = useRef(performSync);
  useEffect(() => { performSyncRef.current = performSync; }, [performSync]);
  const lastAutoSyncRef = useRef(0);

  useEffect(() => {
    if (!isLoaded || !user?.id) return;
    const INTERVALO_MIN_MS = 5 * 60_000;
    const CADA_MS = 15 * 60_000;

    const podeSincronizar = () =>
      document.visibilityState === 'visible' &&
      !(typeof navigator !== 'undefined' && navigator.onLine === false);

    const aoVoltarParaAba = async () => {
      if (!podeSincronizar()) return;
      if (Date.now() - lastAutoSyncRef.current < INTERVALO_MIN_MS) return;
      lastAutoSyncRef.current = Date.now();
      await performSyncRef.current();
      // Gerar caderno semanal de erros ao voltar para a aba (dados locais)
      if (user?.id) {
        try {
          const result = await generateWeeklyErrorNotebookIfNeeded(user.id, getNow());
          if (result.created) {
            toast.success(`Seu caderno de erros da semana está pronto (${result.count} questões)`, {
              action: {
                label: 'Abrir',
                onClick: () => {
                  window.dispatchEvent(new CustomEvent('cadernos-updated'));
                  navigate('/simulados');
                },
              },
            });
            window.dispatchEvent(new CustomEvent('cadernos-updated'));
          }
        } catch (err) {
          console.warn('⚠️ [AppShell] Erro ao gerar caderno semanal de erros (visibilitychange):', err);
        }
      }
    };
    const aoReconectar = async () => {
      if (!podeSincronizar()) return;
      lastAutoSyncRef.current = Date.now();
      await performSyncRef.current();
      // Gerar caderno semanal de erros ao reconectar
      if (user?.id) {
        try {
          const result = await generateWeeklyErrorNotebookIfNeeded(user.id, getNow());
          if (result.created) {
            toast.success(`Seu caderno de erros da semana está pronto (${result.count} questões)`, {
              action: {
                label: 'Abrir',
                onClick: () => {
                  window.dispatchEvent(new CustomEvent('cadernos-updated'));
                  navigate('/simulados');
                },
              },
            });
            window.dispatchEvent(new CustomEvent('cadernos-updated'));
          }
        } catch (err) {
          console.warn('⚠️ [AppShell] Erro ao gerar caderno semanal de erros (online):', err);
        }
      }
    };

    document.addEventListener('visibilitychange', aoVoltarParaAba);
    window.addEventListener('online', aoReconectar);
    const timer = setInterval(aoVoltarParaAba, CADA_MS);
    return () => {
      document.removeEventListener('visibilitychange', aoVoltarParaAba);
      window.removeEventListener('online', aoReconectar);
      clearInterval(timer);
    };
  }, [isLoaded, user?.id]);

  const handleLogout = async () => {
    const ok = await confirmDialog({
      title: "Sair da conta?",
      description: "Você será redirecionado para a tela de login.",
      confirmText: "Sair",
      cancelText: "Cancelar",
      destructive: true,
    });
    if (ok && (await prepararSaida(user?.id))) {
      try {
        await signOut();
        if (user?.id) limparCacheAulas(user.id);
        localStorage.removeItem('revisaflash_user_id');
        navigate('/login');
      } catch (error) {
        if (user?.id) limparCacheAulas(user.id);
        localStorage.removeItem('revisaflash_user_id');
        window.location.href = '/login';
      }
    }
  };

  if (!isLoaded || flashcardsLoading) {
    return <LoadingScreen />;
  }

  return (
    <div className="min-h-screen overflow-x-hidden" style={{ backgroundColor: 'var(--sidebar)' }}>
      
      {/* 🔥 TUTORIAIS AQUI */}
      {user?.id && showCarousel && (
        <NewOnboarding 
          userId={user.id} 
          onFinish={() => {
            setShowCarousel(false); 
            setShowTour(true); 
            localStorage.setItem('tour_active', 'true');
            localStorage.setItem('tour_step', '0');
          }} 
        />
      )}

      {user?.id && showTour && (
        <GuidedTour 
          userId={user.id} 
          forceOpen={true}
          currentPath={pathname}
          onNavigate={(path) => navigate(path)}
          onFinish={() => {
            setShowTour(false);
            localStorage.removeItem('tour_active');
            localStorage.removeItem('tour_step');
            localStorage.setItem(`tour_completed_${user.id}`, "true");
          }}
        />
      )}

      {/* AQUI COMEÇA O APP NORMAL */}
      <aside
        data-rf-chrome
        className={`fixed inset-y-0 left-0 z-40 hidden flex-col lg:flex transition-all duration-300 ${
          isSidebarMinimized ? "w-[76px]" : "w-[248px]"
        }`}
        style={{ backgroundColor: 'var(--sidebar)' }}
      >
        <div className={`flex items-center ${isSidebarMinimized ? "justify-center px-2 py-5" : "gap-2.5 px-5 py-5 justify-between"}`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <UnaVoxLogo variant="simbolo" className="h-8 w-auto" />
            {!isSidebarMinimized && (
              <div className="truncate">
                <div className="font-display text-base font-bold tracking-tight text-white">Una Vox</div>
              </div>
            )}
          </div>
          <button
            onClick={toggleSidebarMinimized}
            className={`grid h-7 w-7 place-items-center rounded-md text-white/60 hover:bg-white/10 hover:text-white transition-colors ${
              isSidebarMinimized ? "absolute -right-3 top-6 bg-sidebar border border-white/20 shadow-md rounded-full" : ""
            }`}
            title={isSidebarMinimized ? "Expandir menu" : "Minimizar menu"}
            aria-label={isSidebarMinimized ? "Expandir menu" : "Minimizar menu"}
          >
            {isSidebarMinimized ? <PanelLeftOpen className="h-3.5 w-3.5" /> : <PanelLeftClose className="h-3.5 w-3.5" />}
          </button>
        </div>

        <nav className="mt-2 flex-1 space-y-1 px-3">
          {!isSidebarMinimized && (
            <div className="px-3 pb-2 text-[10px] font-medium uppercase tracking-[0.18em] text-white/50">Principal</div>
          )}
          {[...TODAS_ROTAS, ...(assistente.disponivel ? [ROTA_CEREBRO] : [])].map((r) => (
            <NavItem
              key={r.to}
              to={r.to}
              label={r.label}
              iconKey={r.icon as RouteIcon}
              active={pathname === r.to}
              badge={r.to === "/comunidade" ? comunidadeBadge : undefined}
              minimized={isSidebarMinimized}
            />
          ))}
        </nav>

        <div className="space-y-3 p-3">
          {streak > 0 && !isSidebarMinimized && (
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-2 text-xs">
              <Flame className="h-3.5 w-3.5 text-primary" />
              <span className="font-semibold text-white">{streak} dias</span>
              <span className="text-white/60">de sequência</span>
            </div>
          )}
          {!isSidebarMinimized && (
            <div className="flex items-center gap-2 text-[10px] text-white/50">
              <RefreshCw className="h-3 w-3" />
              {lastSyncTime ? `Sincronizado às ${lastSyncTime}` : "Nunca sincronizado"}
            </div>
          )}
          <div className={`flex items-center gap-3 rounded-full bg-white/5 p-2 ${isSidebarMinimized ? "justify-center p-1.5" : ""}`}>
            <UserAvatar
              fotoUrl={avatarFromSupabase}
              avatarTipo={avatarTipo}
              avatarId={avatarId}
              nome={profileName}
              className="h-9 w-9"
            />
            {!isSidebarMinimized && (
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold text-white">{profileName}</div>
                <div className="truncate text-[10px] text-white/50">Estudante</div>
              </div>
            )}
            {!isSidebarMinimized && (
              <button onClick={handleLogout} className="grid h-7 w-7 place-items-center rounded-md text-white/50 hover:bg-white/10 hover:text-white transition-colors" aria-label="Sair">
                <LogOut className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {isSidebarMinimized && (
            <div className="flex justify-center pt-1">
              <button
                onClick={toggleSidebarMinimized}
                className="grid h-8 w-8 place-items-center rounded-full bg-white/10 text-white/80 hover:bg-white/20 hover:text-white transition-colors"
                title="Expandir menu"
                aria-label="Expandir menu"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </aside>

      <div data-rf-recuo className={`transition-all duration-300 ${isSidebarMinimized ? "lg:pl-[76px]" : "lg:pl-[248px]"}`}>
        <div data-rf-moldura className="p-2 lg:p-3" style={{ backgroundColor: 'var(--sidebar)' }}>
          <div
            data-rf-cartao
            className="flex flex-col overflow-hidden"
            style={{
              backgroundColor: 'var(--background)',
              borderRadius: '1.75rem',
              boxShadow: '0 6px 0 0 var(--accent)',
              minHeight: 'calc(100vh - 16px)',
            }}
          >
            {dialogoSaida}
            <header data-rf-chrome className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between border-b border-border bg-background/80 px-4 backdrop-blur-md sm:px-6 lg:px-8">
              <div className="flex min-w-0 items-center gap-3">
                <Link to="/" className="flex items-center gap-2 lg:hidden">
                  <UnaVoxLogo variant="simbolo" className="h-7 w-auto" />
                  <span className="font-display text-sm font-semibold">Una Vox</span>
                </Link>
                <div className="hidden items-center gap-2 text-xs lg:flex">
                  <span className="text-foreground/40">Una Vox</span>
                  {breadcrumb && (
                    <>
                      <ChevronRight className="h-3 w-3 text-foreground/30" />
                      <span className="text-foreground/70">{breadcrumb}</span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 sm:gap-3">
                <NotificacoesBell userId={user?.id} />
                {assistente.disponivel && <BotaoAssistente aberto={assistente.aberto} onClick={assistente.alternar} />}
                {anotacaoRapida.disponivel && <BotaoAnotacaoRapida aberta={anotacaoRapida.aberta} onClick={anotacaoRapida.alternar} />}
                <button
                  onClick={() => performSync(true)}
                  disabled={isSyncing}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground/60 hover:bg-surface-2 transition-colors disabled:opacity-50"
                >
                  {isSyncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  <span className="hidden sm:inline">Sincronizar</span>
                </button>

                {streak > 0 && (
                  <div className="flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-primary rf-pulse" />
                    <span className="text-xs font-medium text-primary">{streak}d</span>
                  </div>
                )}
              </div>
            </header>

            <main data-rf-main className="rf-fade-in mx-auto w-full max-w-7xl flex-1 overflow-x-hidden px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-10">
              {title && (
                <div data-rf-chrome id={`${breadcrumb?.toLowerCase() || 'page'}-header`} className="mb-6 flex flex-col gap-1">
                  {breadcrumb && <span className="text-[11px] font-medium uppercase tracking-widest text-foreground/40">{breadcrumb}</span>}
                  <h1 className="font-display text-2xl font-bold tracking-tight text-balance sm:text-3xl">{title}</h1>
                </div>
              )}
              {children}
            </main>
          </div>
        </div>
      </div>

      <BottomNav pathname={pathname} comunidadeBadge={comunidadeBadge} />
    </div>
  );
}

function NavItem({ to, label, iconKey, active, badge, minimized }: { to: string; label: string; iconKey: RouteIcon; active: boolean; badge?: number; minimized?: boolean; }) {
  const Icon = ICONS[iconKey];
  const showBadge = typeof badge === "number" && badge > 0;
  return (
    <Link
      to={to}
      title={minimized ? label : undefined}
      className={[
        "flex items-center gap-3 rounded-full px-3 py-2.5 text-sm font-medium transition-colors relative",
        active ? "bg-[#1a0512] text-primary" : "text-white/80 hover:bg-white/10 hover:text-white",
        minimized ? "justify-center px-0 py-3" : "",
      ].join(" ")}
    >
      <Icon className="h-4 w-4 shrink-0" />
      {!minimized && <span className="truncate">{label}</span>}
      {showBadge ? (
        <span className={minimized ? "absolute right-1 top-1 h-2 w-2 rounded-full bg-primary" : "ml-auto min-w-[20px] rounded-full bg-primary px-1.5 py-0.5 text-center text-[10px] font-bold tabular-nums text-primary-foreground"}>
          {!minimized && (badge! > 99 ? "99+" : badge)}
        </span>
      ) : (
        !minimized && active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-primary" />
      )}
    </Link>
  );
}

function BottomNav({ pathname, comunidadeBadge }: { pathname: string; comunidadeBadge?: number }) {
  const [isMaisOpen, setIsMaisOpen] = useState(false);
  const showMaisDot = typeof comunidadeBadge === "number" && comunidadeBadge > 0;

  useEffect(() => {
    setIsMaisOpen(false);
  }, [pathname]);

  return (
    <>
      <nav data-rf-chrome className="fixed inset-x-3 bottom-3 z-40 lg:hidden">
        <div
          className="mx-auto flex w-full max-w-md items-center justify-around gap-1 rounded-3xl px-2 py-2"
          style={{
            backgroundColor: 'color-mix(in oklab, var(--sidebar) 92%, transparent)',
            border: '1px solid color-mix(in oklab, var(--foreground) 12%, transparent)',
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
            boxShadow: '0 12px 32px -12px rgba(0,0,0,0.6)',
          }}
        >
          {MAIN_ROTAS.map((r) => {
            const Icon = ICONS[r.icon as RouteIcon];
            const active = pathname === r.to;
            return (
              <Link
                key={r.to}
                to={r.to}
                className={[
                  "flex flex-1 flex-col items-center gap-0.5 rounded-2xl px-1 py-1.5 transition-colors",
                  active ? "text-primary" : "text-foreground/55 hover:text-foreground/80",
                ].join(" ")}
              >
                <Icon className="h-5 w-5" strokeWidth={active ? 2.4 : 2} />
                <span className={["text-[10px] leading-tight truncate", active ? "font-bold" : "font-medium"].join(" ")}>
                  {r.label}
                </span>
              </Link>
            );
          })}

          <button
            onClick={() => setIsMaisOpen(true)}
            className={[
              "flex flex-1 flex-col items-center gap-0.5 rounded-2xl px-1 py-1.5 transition-colors",
              isMaisOpen ? "text-primary" : "text-foreground/55 hover:text-foreground/80",
            ].join(" ")}
          >
            <div className="relative">
              <MoreHorizontal className="h-5 w-5" />
              {showMaisDot && (
                <span className="absolute -right-1.5 -top-1 h-2 w-2 rounded-full bg-primary ring-2 ring-[color:var(--sidebar)]" />
              )}
            </div>
            <span className="text-[10px] leading-tight truncate font-medium">Mais</span>
          </button>
        </div>
      </nav>

      {isMaisOpen && (
        <div
          className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm lg:hidden transition-opacity"
          onClick={() => setIsMaisOpen(false)}
        >
          <div
            className="absolute bottom-0 left-0 right-0 rounded-t-3xl border-t border-border bg-surface p-5 pb-8 shadow-2xl animate-in slide-in-from-bottom"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-display font-bold">Mais opções</h3>
              <button onClick={() => setIsMaisOpen(false)} className="p-2 bg-muted rounded-full">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {MAIS_ROTAS.map((r) => {
                const Icon = ICONS[r.icon as RouteIcon];
                const active = pathname === r.to;
                const itemBadge = r.to === "/comunidade" ? comunidadeBadge : undefined;
                const showItemBadge = typeof itemBadge === "number" && itemBadge > 0;
                return (
                  <Link
                    key={r.to}
                    to={r.to}
                    className={[
                      "relative flex items-center gap-3 rounded-2xl border border-border p-4 transition-colors",
                      active ? "bg-primary/10 border-primary/30 text-primary" : "bg-background text-foreground/80 hover:bg-muted",
                    ].join(" ")}
                  >
                    <Icon className="h-5 w-5 shrink-0" />
                    <span className="text-sm font-semibold">{r.label}</span>
                    {showItemBadge && (
                      <span className="absolute right-2 top-2 min-w-[18px] rounded-full bg-primary px-1.5 py-0.5 text-center text-[10px] font-bold tabular-nums text-primary-foreground">
                        {itemBadge! > 99 ? "99+" : itemBadge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}