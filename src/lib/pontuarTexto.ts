// src/lib/pontuarTexto.ts
//
// Pede à função /api/pontuar (Gemini) para pontuar um texto ditado.
// Trava de segurança: se a IA trocar, tirar ou acrescentar qualquer palavra,
// a resposta é descartada e o texto ditado fica como estava.

/** Separa só as palavras (ignora pontuação, espaços e maiúsculas). */
export function palavrasDoTexto(texto: string): string[] {
  return texto
    .toLocaleLowerCase("pt-BR")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/** Verdadeiro se os dois textos têm exatamente as mesmas palavras, na mesma ordem. */
export function mesmasPalavras(a: string, b: string): boolean {
  const x = palavrasDoTexto(a);
  const y = palavrasDoTexto(b);
  return x.length === y.length && x.every((palavra, i) => palavra === y[i]);
}

/** Textos com menos palavras que isso não valem uma chamada à IA. */
export const MINIMO_PALAVRAS = 3;

export type CodigoErroPontuacao = "indisponivel" | "limite" | "rede" | "invalido";

export type ResultadoPontuacao =
  { tipo: "ok"; texto: string } | { tipo: "erro"; codigo: CodigoErroPontuacao };

export function mensagemErroPontuacao(codigo: CodigoErroPontuacao): string | null {
  switch (codigo) {
    case "indisponivel":
      return "A pontuação por IA não está disponível agora. Mantive o texto como você falou.";
    case "limite":
      return "O limite gratuito da IA foi atingido por enquanto. Mantive o texto como você falou.";
    case "rede":
      return "Sem conexão para pontuar com IA. Mantive o texto como você falou.";
    default:
      return null; // resposta rejeitada pela trava: sem aviso, só mantém o texto
  }
}

async function obterTokenClerk(): Promise<string | null> {
  try {
    const clerk = (
      globalThis as unknown as {
        Clerk?: { session?: { getToken?: () => Promise<string | null> } };
      }
    ).Clerk;
    return (await clerk?.session?.getToken?.()) ?? null;
  } catch {
    return null;
  }
}

export async function pontuarTexto(texto: string): Promise<ResultadoPontuacao> {
  const limpo = texto.trim();
  if (palavrasDoTexto(limpo).length < MINIMO_PALAVRAS) return { tipo: "ok", texto: limpo };

  const token = await obterTokenClerk();
  if (!token) return { tipo: "erro", codigo: "indisponivel" };

  let resposta: Response;
  try {
    resposta = await fetch("/api/pontuar", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ texto: limpo }),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    return { tipo: "erro", codigo: "rede" };
  }

  if (resposta.status === 429) return { tipo: "erro", codigo: "limite" };
  if (!resposta.ok) return { tipo: "erro", codigo: "indisponivel" };

  let corpo: { texto?: unknown };
  try {
    corpo = (await resposta.json()) as { texto?: unknown };
  } catch {
    return { tipo: "erro", codigo: "indisponivel" };
  }
  const pontuado = typeof corpo.texto === "string" ? corpo.texto.trim() : "";
  if (!pontuado || !mesmasPalavras(limpo, pontuado)) return { tipo: "erro", codigo: "invalido" };
  return { tipo: "ok", texto: pontuado };
}
