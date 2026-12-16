// Garante a correção do "reset quando a internet cai":
// no PRIMEIRO render depois de ficar offline, o usuário já tem que estar
// carregado. Antes, esse render vinha com isLoaded=false/user=null e o
// ClerkProtectedRoute trocava a tela inteira por "Verificando acesso...".
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";

const clerk = vi.hoisted(() => ({ valor: { user: null as any, isLoaded: false, isSignedIn: false } }));
vi.mock("@clerk/react", () => ({ useUser: () => clerk.valor }));

import { UserProvider, useAppUser } from "./UserContext";

function Sonda() {
  const { user, isLoaded, isSignedIn } = useAppUser();
  return <span>{JSON.stringify({ id: user?.id ?? null, isLoaded, isSignedIn })}</span>;
}
const ler = (html: string) =>
  JSON.parse(html.replace(/<[^>]+>/g, "").replace(/&quot;/g, '"'));

const clerkLogado = {
  user: { id: "user_clerk", fullName: "Ana", username: null, emailAddresses: [] },
  isLoaded: true,
  isSignedIn: true,
};

describe("UserProvider ao cair a internet", () => {
  beforeEach(() => {
    vi.stubGlobal("window", { addEventListener() {}, removeEventListener() {} });
    vi.stubGlobal("localStorage", { getItem: () => null, setItem() {}, removeItem() {} });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("offline com o Clerk já carregado: usuário continua carregado e logado no 1º render", () => {
    vi.stubGlobal("navigator", { onLine: false });
    clerk.valor = clerkLogado;
    const r = ler(renderToString(<UserProvider><Sonda /></UserProvider>));
    expect(r).toEqual({ id: "user_clerk", isLoaded: true, isSignedIn: true });
  });

  it("offline sem Clerk, com id guardado no aparelho: já vem logado no 1º render (sem 'piscar' sem usuário)", () => {
    vi.stubGlobal("navigator", { onLine: false });
    vi.stubGlobal("localStorage", { getItem: (k: string) => (k === "revisaflash_user_id" ? "user_local" : null), setItem() {}, removeItem() {} });
    clerk.valor = { user: null, isLoaded: false, isSignedIn: false };
    const r = ler(renderToString(<UserProvider><Sonda /></UserProvider>));
    expect(r).toEqual({ id: "user_local", isLoaded: true, isSignedIn: true });
  });

  it("offline sem Clerk e sem id guardado: carregado e deslogado (vai para o login)", () => {
    vi.stubGlobal("navigator", { onLine: false });
    clerk.valor = { user: null, isLoaded: false, isSignedIn: false };
    const r = ler(renderToString(<UserProvider><Sonda /></UserProvider>));
    expect(r).toEqual({ id: null, isLoaded: true, isSignedIn: false });
  });

  it("online: continua esperando o Clerk carregar, como sempre", () => {
    vi.stubGlobal("navigator", { onLine: true });
    clerk.valor = { user: null, isLoaded: false, isSignedIn: false };
    const r = ler(renderToString(<UserProvider><Sonda /></UserProvider>));
    expect(r).toEqual({ id: null, isLoaded: false, isSignedIn: false });
  });
});
