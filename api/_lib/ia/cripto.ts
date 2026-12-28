// api/_lib/ia/cripto.ts

import crypto from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12; // 12 bytes para GCM

function obterChaveMestra(): Buffer {
  const chaveHex = process.env.IA_CHAVE_MESTRA || "";
  if (!chaveHex) {
    throw new Error("IA_CHAVE_MESTRA não configurada.");
  }
  // Se estiver em hex de 32 bytes (64 caracteres hex) ou string de 32 chars
  if (chaveHex.length === 64) {
    return Buffer.from(chaveHex, "hex");
  }
  // Caso contrário, deriva ou faz hash sha256 para garantir 32 bytes exatos
  return crypto.createHash("sha256").update(chaveHex).digest();
}

export function criptografarChave(chavePlana: string, provedor: string): string {
  const chaveMestra = obterChaveMestra();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, chaveMestra, iv);
  
  // Usar provedor como AAD (Additional Authenticated Data)
  cipher.setAAD(Buffer.from(provedor, "utf-8"));

  const criptografado = Buffer.concat([
    cipher.update(chavePlana, "utf-8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  // Formato armazenado: iv:tag:criptografado (tudo em hex)
  return [
    iv.toString("hex"),
    tag.toString("hex"),
    criptografado.toString("hex"),
  ].join(":");
}

export function descriptografarChave(dadoCriptografado: string, provedor: string): string {
  const partes = dadoCriptografado.split(":");
  if (partes.length !== 3) {
    throw new Error("Formato de chave criptografada inválido.");
  }

  const [ivHex, tagHex, textoHex] = partes;
  const chaveMestra = obterChaveMestra();
  
  const iv = Buffer.from(ivHex, "hex");
  const tag = Buffer.from(tagHex, "hex");
  const textoCifrado = Buffer.from(textoHex, "hex");

  const decipher = crypto.createDecipheriv(ALGORITHM, chaveMestra, iv);
  decipher.setAAD(Buffer.from(provedor, "utf-8"));
  decipher.setAuthTag(tag);

  const decifrado = Buffer.concat([
    decipher.update(textoCifrado),
    decipher.final(),
  ]);

  return decifrado.toString("utf-8");
}
