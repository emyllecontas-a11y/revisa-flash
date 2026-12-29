import { AssistenteProvider } from "@/contexts/AssistenteContext";
import type { ComponentType } from "react";
import { createBrowserRouter, Navigate, Outlet } from "react-router-dom";
import { AuthenticateWithRedirectCallback, SignIn } from "@clerk/react";

// Importa as páginas
// import Cadastro from './routes/cadastro'; // Temporariamente comentado (Parte C)
import Login from "./routes/login";
// 🔥 NOVA: tela única que junta "Compartilhado comigo" + "Amizades"

import { ClerkProtectedRoute } from "./components/ClerkProtectedRoute";
import { FloatingSessionCard } from "./components/FloatingSessionCard";
import { CheckinPromptDialog } from "./components/CheckinPromptDialog";
import { ContextoEstudoProvider } from './contexts/ContextoEstudoContext';
import { AnotacaoRapidaProvider } from './contexts/AnotacaoRapidaContext';

// ---------------------------------------------------------------------------
// CARREGAMENTO SOB DEMANDA (code-splitting)
// Cada tela vira um arquivo separado que só é baixado quando a usuária abre
// aquela tela. Antes, todas as telas (e libs pesadas como PDF e gráficos)
// iam juntas no primeiro carregamento.
// ---------------------------------------------------------------------------
type RouteModule = { default: ComponentType };

/** Tela protegida (exige login): carrega o módulo e embrulha no ClerkProtectedRoute. */
const protegida = (loader: () => Promise<RouteModule>) => async () => {
  const { default: Page } = await loader();
  return {
    element: (
      <ClerkProtectedRoute>
        <Page />
      </ClerkProtectedRoute>
    ),
  };
};

/** Tela pública (sem login). */
const publica = (loader: () => Promise<RouteModule>) => async () => {
  const { default: Page } = await loader();
  return { element: <Page /> };
};

/** Componente exportado por nome (usado nas sub-rotas de Aulas). */
const nomeado =
  <K extends string>(loader: () => Promise<Record<K, ComponentType>>, nome: K) =>
  async () => {
    const mod = await loader();
    return { Component: mod[nome] };
  };

function TelaCarregando() {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <p className="text-sm text-foreground/55">Carregando...</p>
    </div>
  );
}

// Moldura de todas as telas: além da tela atual, mantém o cartão flutuante da sessão de estudo.
function RaizComCartao() {
  return (
    <ContextoEstudoProvider>
      <AssistenteProvider>
        <AnotacaoRapidaProvider>
          <Outlet />
          <FloatingSessionCard />
          <CheckinPromptDialog />
        </AnotacaoRapidaProvider>
      </AssistenteProvider>
    </ContextoEstudoProvider>
  );
}

function ClerkCatchAll() {
  return null;
}

export const router = createBrowserRouter([
  {
    // Rota-pai sem caminho: não altera nenhuma URL. Serve só para mostrar
    // "Carregando..." enquanto a primeira tela (carregada sob demanda) chega.
    hydrateFallbackElement: <TelaCarregando />,
    Component: RaizComCartao,
    children: [
      {
        path: "/",
        lazy: protegida(() => import("./routes/index")),
      },
      {
        path: "/login/*",
        element: <Login />,
      },
      // {
      //   path: '/cadastro/*',
      //   element: <Cadastro />,
      // }, // Temporariamente comentado (Parte C)
      {
        path: "/sso-callback",
        element: <AuthenticateWithRedirectCallback />,
      },
      {
        path: "/reset-senha/*",
        element: (
          <div className="min-h-screen flex items-center justify-center bg-background px-4 py-10">
            <div className="w-full max-w-md">
              <SignIn
                routing="path"
                path="/reset-senha"
                signUpUrl="/login"
                appearance={{
                  variables: {
                    colorPrimary: "#FE7802",
                    colorBackground: "#290E1F",
                    colorText: "#FFFFFF",
                    colorTextSecondary: "#C0C0D0",
                    borderRadius: "0.75rem",
                    fontFamily: "Plus Jakarta Sans, sans-serif",
                  },
                  elements: {
                    card: "background: #38192B; border: 1px solid rgba(255,255,255,0.1); border-radius: 1rem; padding: 2rem; width: 100%; box-shadow: 0 20px 60px rgba(0,0,0,0.5);",
                    formButtonPrimary:
                      "background: #FE7802; color: #FFFFFF; font-weight: 600; padding: 0.625rem; width: 100%; border-radius: 9999px; transition: all 0.2s; border: none; cursor: pointer; font-size: 0.875rem;",
                    formFieldInput:
                      "background: #290E1F; border: 1px solid #503243; padding: 0.625rem; border-radius: 9999px; color: #FFFFFF !important; width: 100%; outline: none; transition: all 0.2s; font-size: 0.875rem;",
                    formFieldLabel:
                      "color: #FFFFFF !important; font-size: 0.875rem; font-weight: 500; display: block; margin-bottom: 0.25rem;",
                    footerActionLink:
                      "color: #FE7802 !important; text-decoration: underline; font-weight: 500; font-size: 0.875rem;",
                    dividerLine: "background: #503243; height: 1px;",
                    dividerText: "color: #BCA7B4; font-size: 0.75rem; padding: 0 0.5rem;",
                  },
                }}
              />
            </div>
          </div>
        ),
      },
      {
        path: "/landing",
        lazy: publica(() => import("./routes/landing")),
      },
      {
        path: "/flashcards",
        lazy: protegida(() => import("./routes/flashcards")),
      },
      {
        path: "/erros",
        lazy: protegida(() => import("./routes/erros")),
      },
      {
        path: "/simulados",
        lazy: protegida(() => import("./routes/simulados")),
      },
      {
        path: "/simulados/:id",
        lazy: protegida(() => import("./routes/simulados.$id")),
      },
      {
        path: "/listas/:id",
        lazy: protegida(() => import("./routes/listas.$id")),
      },
      {
        path: "/conteudo",
        lazy: protegida(() => import("./routes/conteudo")),
      },
      {
        path: "/configuracoes",
        lazy: protegida(() => import("./routes/configuracoes")),
      },
      {
        path: "/caderno/:tipo/:id",
        lazy: protegida(() => import("./routes/caderno")),
      },
      {
        path: "/cerebro",
        lazy: protegida(() => import("./routes/cerebro")),
      },
      {
        path: "/cerebro/assunto/:tipo/:id",
        lazy: protegida(() => import("./routes/cerebro.assunto")),
      },
      {
        path: "/cerebro/nota/:id",
        lazy: protegida(() => import("./routes/cerebro.nota.$id")),
      },
      {
        path: "/cerebro/conceito/:chave",
        lazy: protegida(() => import("./routes/cerebro.conceito")),
      },
      {
        path: "/cerebro/mapa",
        lazy: protegida(() => import("./routes/cerebro.mapa")),
      },
      {
        path: "/revisar",
        lazy: protegida(() => import("./routes/revisar")),
      },
      {
        path: "/calendario",
        lazy: protegida(() => import("./routes/calendario")),
      },
      {
        path: "/sessoes",
        lazy: protegida(() => import("./routes/sessoes")),
      },
      {
        path: "/aulas",
        lazy: protegida(() => import("./routes/aulas")),
        // Novo visual de Aulas: 3 telas dentro da mesma moldura (src/routes/aulas.tsx)
        children: [
          {
            index: true,
            lazy: nomeado(
              () => import("./components/aulas-redesign/DisciplinasGrid"),
              "DisciplinasGrid",
            ),
          },
          {
            path: ":disciplinaId",
            lazy: nomeado(() => import("./components/aulas-redesign/TopicosLista"), "TopicosLista"),
          },
          {
            path: ":disciplinaId/topico/:assuntoSlug",
            lazy: nomeado(
              () => import("./components/aulas-redesign/AulasDoTopico"),
              "AulasDoTopico",
            ),
          },
          {
            path: ":disciplinaId/topico/:assuntoSlug/:subSlug",
            lazy: nomeado(
              () => import("./components/aulas-redesign/AulasDoTopico"),
              "AulasDoTopico",
            ),
          },
          {
            path: ":disciplinaId/:aulaId",
            lazy: nomeado(() => import("./components/aulas-redesign/AulaDetalhe"), "AulaDetalhe"),
          },
        ],
      },
      // 🔥 NOVA ROTA UNIFICADA
      {
        path: "/comunidade",
        lazy: protegida(() => import("./routes/comunidade")),
      },
      // 🔥 Redirecionamentos das rotas antigas (mantém links funcionando)
      {
        path: "/compartilhados",
        element: <Navigate to="/comunidade?tab=compartilhado" replace />,
      },
      {
        path: "/amigas",
        element: <Navigate to="/comunidade?tab=amizades" replace />,
      },
      {
        path: "/teste-pdf",
        lazy: protegida(() => import("./routes/teste-pdf")),
      },
      {
        path: "/teste-parser",
        lazy: protegida(() => import("./routes/teste-parser")),
      },
      {
        path: "/pdf/:fileId",
        lazy: protegida(() => import("./routes/pdf.$fileId")),
      },
      {
        path: "*",
        element: <ClerkCatchAll />,
      },
    ],
  },
]);
