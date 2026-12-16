// src/contexts/UserContext.tsx
import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useUser as useClerkUser } from '@clerk/react';

type User = {
  id: string;
  fullName: string | null;
  emailAddresses: { emailAddress: string }[];
  username: string | null;
} | null;

type UserContextType = {
  user: User;
  isLoaded: boolean;
  isSignedIn: boolean;
  userId: string | null;
};

const UserContext = createContext<UserContextType | undefined>(undefined);

// Hook para usar em toda a aplicação
export const useAppUser = () => {
  const context = useContext(UserContext);
  if (context === undefined) {
    throw new Error('useAppUser must be used within a UserProvider');
  }
  return context;
};

// Provedor
//
// IMPORTANTE (correção da "tela que reseta quando a internet cai"):
// o usuário NUNCA pode ficar "não carregado" só porque a conexão mudou.
// Antes, ao cair a internet havia um render com isLoaded=false/user=null (o
// usuário offline só era preenchido por um useEffect, depois), e o
// ClerkProtectedRoute trocava a tela inteira por "Verificando acesso...",
// desmontando tudo e apagando o que estava em memória (questões sorteadas,
// posição, respostas). Agora o valor é calculado no próprio render:
//   1. Clerk já carregou e há sessão → usa o Clerk (online ou offline; o Clerk
//      guarda o usuário em memória).
//   2. Sem Clerk e offline → último usuário conhecido nesta sessão do app.
//   3. Sem isso → id guardado no aparelho (revisaflash_user_id).
export const UserProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator === 'undefined' ? true : navigator.onLine !== false
  );
  const clerkUser = useClerkUser();
  const ultimoUsuarioRef = useRef<User>(null);

  // Monitora online/offline
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // 🔥 Limpeza de identidade local quando o Clerk confirma que não há sessão.
  // Cobre: logout explícito, expiração de sessão, logout em outra aba,
  // remoção de conta, ações administrativas — qualquer caso em que o Clerk
  // diga "ninguém está logado", a chave local é apagada.
  useEffect(() => {
    if (!clerkUser.isLoaded) return;
    if (clerkUser.isSignedIn) return;
    ultimoUsuarioRef.current = null;
    try {
      localStorage.removeItem('revisaflash_user_id');
    } catch { /* ignore */ }
  }, [clerkUser.isLoaded, clerkUser.isSignedIn]);

  const { user: cUser, isLoaded: cLoaded, isSignedIn: cSignedIn } = clerkUser;

  const value = useMemo<UserContextType>(() => {
    // 1. Clerk com sessão ativa (vale também offline).
    if (cLoaded && cSignedIn && cUser) {
      const mappedUser: NonNullable<User> = {
        id: cUser.id,
        fullName:
          cUser.fullName ||
          cUser.username ||
          cUser.emailAddresses?.[0]?.emailAddress?.split('@')[0] ||
          null,
        emailAddresses: cUser.emailAddresses || [],
        username: cUser.username || null,
      };
      ultimoUsuarioRef.current = mappedUser;
      return { user: mappedUser, isLoaded: true, isSignedIn: true, userId: mappedUser.id };
    }

    // 2. Online: comportamento de sempre (espera o Clerk / sem sessão).
    if (isOnline) {
      return {
        user: null,
        isLoaded: cLoaded,
        isSignedIn: !!cSignedIn,
        userId: null,
      };
    }

    // 3. Offline e o Clerk não tem usuário: último conhecido, ou o id do aparelho.
    const ultimo = ultimoUsuarioRef.current;
    if (ultimo) {
      return { user: ultimo, isLoaded: true, isSignedIn: true, userId: ultimo.id };
    }
    let idLocal: string | null = null;
    try {
      idLocal = localStorage.getItem('revisaflash_user_id');
    } catch { /* ignore */ }
    if (idLocal) {
      const offlineUser: NonNullable<User> = {
        id: idLocal,
        fullName: 'Usuário Offline',
        emailAddresses: [{ emailAddress: 'offline@local' }],
        username: 'offline_user',
      };
      ultimoUsuarioRef.current = offlineUser;
      return { user: offlineUser, isLoaded: true, isSignedIn: true, userId: idLocal };
    }
    return { user: null, isLoaded: true, isSignedIn: false, userId: null };
  }, [cUser, cLoaded, cSignedIn, isOnline]);

  return <UserContext.Provider value={value}>{children}</UserContext.Provider>;
};
