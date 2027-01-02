// src/client.tsx
import 'core-js/actual/iterator'; // Ensina o Safari a usar o Iterator
import React, { useEffect, useState, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { ClerkProvider } from '@clerk/react';
import { ptBR } from '@clerk/localizations';
import { RouterProvider } from 'react-router-dom';
import { router } from './router';
import { FlashcardProvider, useFlashcardContext } from './contexts/FlashcardContext';
import { StudyProvider } from './contexts/StudyContext';
import { ActiveSessionProvider } from './contexts/ActiveSessionContext';
import { PomodoroProvider } from './contexts/PomodoroContext';
import { StudyLaunchProvider } from './contexts/StudyLaunchContext';
import { MusicProvider } from './contexts/MusicContext';
import { LoadingProvider } from './contexts/LoadingContext';
import { ErrorProvider } from './contexts/ErrorContext';
import { StudyRatsProvider } from './contexts/StudyRatsContext';
import { AulaMateriaisProvider } from './contexts/AulaMateriaisContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { UserProvider, useAppUser } from './contexts/UserContext';
import { ConfirmProvider } from './components/ConfirmDialog';
import { MiniMusicPlayer } from './components/MiniMusicPlayer';
import { getDb, syncWithSupabase, syncSeDesatualizado, aquecerDb } from './lib/db';
import { supabase } from './lib/supabaseClient';
import { processPendingOperations } from '@/services/queueService';
import { limparCursoresDaConta } from '@/services/flashcardSync';
import { UnaVoxLogo } from '@/components/UnaVoxLogo';
import './styles.css';
import './styles/pdf.css';
import { addRxPlugin } from 'rxdb';
import { RxDBMigrationPlugin } from 'rxdb/plugins/migration';
import { RxDBUpdatePlugin } from 'rxdb/plugins/update';

addRxPlugin(RxDBMigrationPlugin);
addRxPlugin(RxDBUpdatePlugin);

declare const __BUILD_TIMESTAMP__: string;

const SCHEMA_VERSION = '6';

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

if (!PUBLISHABLE_KEY) {
  throw new Error('❌ Missing Clerk Publishable Key. Add VITE_CLERK_PUBLISHABLE_KEY to your .env file.');
}

// Abre o banco local JÁ, em paralelo ao carregamento do Clerk (só no estado estável:
// mesma versão de schema e usuária conhecida). O fluxo normal de inicialização
// continua igual e apenas encontra o banco já aberto.
if (localStorage.getItem('revisaflash_schema_version') === SCHEMA_VERSION) {
  aquecerDb();
}

function AppContent() {
  const { refreshUserSettings } = useFlashcardContext();
  const { userId } = useAppUser();
  const userIdRef = useRef<string | null>(userId);

  useEffect(() => {
    const handleOnline = () => {
      console.log('📶 Conexão restaurada, processando fila de operações pendentes...');
      if (userIdRef.current) {
        processPendingOperations().catch(console.error);
        syncWithSupabase(userIdRef.current, () => {
          refreshUserSettings();
        }).catch(console.warn);
      }
    };
    window.addEventListener('online', handleOnline);

    import('@/services/queueService').then(({ setupQueueListener }) => {
      setupQueueListener();
    }).catch(err => {
      console.warn('⚠️ Falha ao carregar setupQueueListener:', err);
    });

    return () => {
      window.removeEventListener('online', handleOnline);
    };
  }, [refreshUserSettings]);

  // ⚠️ REALTIME REMOVIDO: O bloco do supabase.channel foi deletado para economizar Egress e Logs.
  // A sincronização agora ocorre por foco na aba e por timer (abaixo).

  useEffect(() => {
    if (!userIdRef.current) return;
    const userId = userIdRef.current;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        // Só sincroniza se o último sync tiver mais de 2 min (trocar de aba é comum
        // e cada sync faz ~38 requisições e varre o banco local inteiro).
        syncSeDesatualizado(userId, () => {
          refreshUserSettings();
        }, 2 * 60 * 1000)
          .catch(err => console.warn('⚠️ Falha ao sincronizar por foco:', err));
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [refreshUserSettings]);

  useEffect(() => {
    if (!userIdRef.current) return;
    const userId = userIdRef.current;

    const intervalId = setInterval(() => {
      // Aba escondida ou sem internet: não gasta rede nem bateria. Ao voltar à aba,
      // o sync por foco cuida de atualizar se estiver velho.
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      syncSeDesatualizado(userId, () => {
        refreshUserSettings();
      }, 4 * 60 * 1000).catch(err => console.warn('⚠️ Falha na sincronização periódica:', err));
    }, 5 * 60 * 1000);

    return () => clearInterval(intervalId);
  }, [refreshUserSettings]);

  return (
    <ConfirmProvider>
      <RouterProvider router={router} />
    </ConfirmProvider>
  );
}

function Root() {
  const { userId, isLoaded, isSignedIn, user } = useAppUser();
  const [ready, setReady] = useState(false);
  const userIdRef = useRef<string | null>(userId);
  const perfilSincronizadoRef = useRef<string | null>(null);

  useEffect(() => {
    if (!userId || !isLoaded || !isSignedIn) return;
    // O objeto `user` do Clerk muda de identidade várias vezes; sem esta guarda o
    // perfil era consultado no Supabase a cada mudança, não só uma vez por sessão.
    if (perfilSincronizadoRef.current === userId) return;
    perfilSincronizadoRef.current = userId;
    const syncProfile = async () => {
      try {
        const { data: existing, error: fetchError } = await supabase
          .from('profiles')
          .select('id')
          .eq('id', userId)
          .maybeSingle();
        if (fetchError) throw fetchError;
        if (!existing) {
          const name = user?.fullName || user?.username || user?.emailAddresses?.[0]?.emailAddress?.split('@')[0] || 'Usuário';
          const email = user?.emailAddresses?.[0]?.emailAddress || null;
          const { error: insertError } = await supabase
            .from('profiles')
            .insert({
              id: userId,
              name: name,
              email: email,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            });
          if (insertError) throw insertError;
          console.log('✅ Perfil criado no Supabase para Clerk user:', userId);
        }
      } catch (error) {
        console.error('❌ Erro ao sincronizar perfil com Supabase:', error);
        perfilSincronizadoRef.current = null; // falhou: tenta de novo na próxima oportunidade
      }
    };
    syncProfile();
  }, [userId, user, isLoaded, isSignedIn]);

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn || !userId) {
      console.log('⏳ Usuário não autenticado – modo visitante ou login pendente.');
      setReady(true);
      return;
    }

    const initialize = async () => {
      try {
        console.log('🔄 Inicializando RxDB para usuário:', userId);
        userIdRef.current = userId;

        // Lê o usuário salvo ANTES de sobrescrever, para detectar troca de conta.
        const savedUserId = localStorage.getItem('revisaflash_user_id');
        const trocaDeConta = savedUserId !== null && savedUserId !== userId;

        localStorage.setItem('revisaflash_user_id', userId);

        const storedVersion = localStorage.getItem('revisaflash_schema_version');
        let bancoFoiDestruido = false;
        if (storedVersion !== SCHEMA_VERSION) {
          console.log(`🔄 Versão do schema mudou (${storedVersion} → ${SCHEMA_VERSION}). Resetando banco local...`);
          try {
            const db = await getDb();
            await db.destroy();
            bancoFoiDestruido = true;
            console.log('✅ Banco local destruído.');
          } catch (destroyError) {
            console.warn('⚠️ Erro ao destruir banco (pode já estar fechado):', destroyError);
          }
          localStorage.removeItem('revisaflash_schema_version');
          await getDb();
          localStorage.setItem('revisaflash_schema_version', SCHEMA_VERSION);
          console.log('✅ Banco recriado com nova versão do schema.');
        } else {
          await getDb();
        }

        // Limpa cursores e flags de reenvio apenas na troca de conta ou quando
        // o banco local foi destruído. Nunca em toda abertura.
        if (trocaDeConta || bancoFoiDestruido) {
          limparCursoresDaConta(userId);
          console.log('🧹 Cursores da conta limpos (troca de conta ou banco recriado).');
        }

        console.log('✅ Banco local inicializado.');
        setReady(true);

        try {
          await syncWithSupabase(userId);
          console.log('✅ Sincronização RxDB concluída!');
          await processPendingOperations();
          console.log('✅ Fila de operações processada.');
        } catch (syncError) {
          console.warn('⚠️ Sincronização falhou (offline ou erro):', syncError);
        }
      } catch (error) {
        console.error('❌ Erro ao inicializar RxDB:', error);
        setReady(true);
      }
    };
    initialize();
  }, [isLoaded, isSignedIn, userId]);

  if (!isLoaded || !ready) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <UnaVoxLogo variant="completa" className="h-14 w-auto animate-pulse" />
          <p className="text-sm text-foreground/55">
            {!isLoaded ? 'Autenticando...' : 'Carregando Una Vox...'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <ThemeProvider>
      <LoadingProvider>
        <FlashcardProvider>
          <StudyProvider>
            <ActiveSessionProvider>
              <PomodoroProvider>
                <StudyLaunchProvider>
                  <MusicProvider>
                    <StudyRatsProvider>
                      <ErrorProvider>
                        <AulaMateriaisProvider>
                          <AppContent />
                        </AulaMateriaisProvider>
                      </ErrorProvider>
                    </StudyRatsProvider>
                    <MiniMusicPlayer />
                  </MusicProvider>
                </StudyLaunchProvider>
              </PomodoroProvider>
            </ActiveSessionProvider>
          </StudyProvider>
        </FlashcardProvider>
      </LoadingProvider>
    </ThemeProvider>
  );
}

function AppWithAuth() {
  return (
    <ClerkProvider
      publishableKey={PUBLISHABLE_KEY}
      localization={ptBR}
      signInUrl="/login"
      signUpUrl="/login"
      fallbackRedirectUrl="/"
      __experimental_billing={{ enabled: true }}
      appearance={{}}
    >
      <UserProvider>
        <Root />
      </UserProvider>
    </ClerkProvider>
  );
}

// Depois de uma publicação, a aba antiga pede arquivos que não existem mais: recarrega sozinha.
// No máximo uma vez por minuto, para nunca ficar recarregando sem parar.
window.addEventListener('vite:preloadError', (evento) => {
  if (!navigator.onLine) return;
  try {
    const ultima = Number(sessionStorage.getItem('rf_recarregou') ?? 0);
    if (Date.now() - ultima < 60_000) return;
    sessionStorage.setItem('rf_recarregou', String(Date.now()));
  } catch {
    return;
  }
  evento.preventDefault();
  window.location.reload();
});

if ('serviceWorker' in navigator) {
  const registerSW = async () => {
    try {
      const swUrl = `/sw.js?v=${__BUILD_TIMESTAMP__}`;
      const registration = await navigator.serviceWorker.register(swUrl, { scope: '/' });
      console.log('✅ Service Worker registrado com sucesso:', registration);
      if (registration.active) {
        registration.active.postMessage({ type: 'CLAIM' });
        console.log('✅ Comando CLAIM enviado para o Service Worker.');
      }
      await navigator.serviceWorker.ready;
      console.log('✅ Service Worker está pronto e controlando a página.');
    } catch (error) {
      console.error('❌ Erro ao registrar Service Worker:', error);
    }
  };
  registerSW();
} else {
  console.warn('⚠️ Service Worker não é suportado neste navegador.');
}

export const manualSync = async () => {
  const userId = localStorage.getItem('revisaflash_user_id');
  if (!userId) {
    console.warn('Usuário não logado');
    return;
  }
  try {
    await syncWithSupabase(userId);
    console.log('✅ Sincronização manual concluída!');
    return true;
  } catch (err) {
    console.error('❌ Erro na sincronização manual:', err);
    throw err;
  }
};

const root = createRoot(document.getElementById('root')!);
root.render(<AppWithAuth />);