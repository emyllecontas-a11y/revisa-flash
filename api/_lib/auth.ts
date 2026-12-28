import type { VercelRequest } from "@vercel/node";
import { createPublicKey, createVerify } from "node:crypto";

interface ChaveJwk {
  kid?: string;
  [campo: string]: unknown;
}

let chavesEmCache: { chaves: ChaveJwk[]; expira: number } | null = null;

async function obterChaves(forcar = false): Promise<ChaveJwk[]> {
  if (!forcar && chavesEmCache && chavesEmCache.expira > Date.now()) return chavesEmCache.chaves;
  const resposta = await fetch("https://api.clerk.com/v1/jwks", {
    headers: { Authorization: `Bearer ${process.env.CLERK_SECRET_KEY}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!resposta.ok) throw new Error(`jwks ${resposta.status}`);
  const corpo = (await resposta.json()) as { keys?: ChaveJwk[] };
  const chaves = corpo.keys ?? [];
  chavesEmCache = { chaves, expira: Date.now() + 60 * 60 * 1000 };
  return chaves;
}

export async function verificarToken(token: string): Promise<string | null> {
  try {
    const partes = token.split(".");
    if (partes.length !== 3) return null;
    const cabecalho = JSON.parse(Buffer.from(partes[0], "base64url").toString("utf8")) as {
      alg?: string;
      kid?: string;
    };
    const carga = JSON.parse(Buffer.from(partes[1], "base64url").toString("utf8")) as {
      sub?: string;
      exp?: number;
      nbf?: number;
    };
    if (cabecalho.alg !== "RS256") return null;

    const agora = Math.floor(Date.now() / 1000);
    if (typeof carga.exp !== "number" || carga.exp < agora - 5) return null;
    if (typeof carga.nbf === "number" && carga.nbf > agora + 5) return null;

    let chave = (await obterChaves()).find((k) => k.kid === cabecalho.kid);
    if (!chave) chave = (await obterChaves(true)).find((k) => k.kid === cabecalho.kid);
    if (!chave) return null;

    const publica = createPublicKey({ key: chave as never, format: "jwk" });
    const valido = createVerify("RSA-SHA256")
      .update(`${partes[0]}.${partes[1]}`)
      .verify(publica, Buffer.from(partes[2], "base64url"));
    return valido && typeof carga.sub === "string" ? carga.sub : null;
  } catch {
    return null;
  }
}

export async function extrairUsuarioReq(req: VercelRequest): Promise<string | null> {
  const cabecalho = req.headers.authorization ?? "";
  const token = cabecalho.startsWith("Bearer ") ? cabecalho.slice(7) : "";
  if (!token) return null;
  return verificarToken(token);
}
