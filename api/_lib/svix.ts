// api/_lib/svix.ts
import { createHmac, timingSafeEqual } from 'node:crypto';

const TOLERANCIA_TEMPO_MS = 5 * 60 * 1000; // 5 minutos

export function verificarAssinaturaSvixBytes(
  secret: string,
  svixId: string | undefined,
  svixTimestamp: string | undefined,
  svixSignature: string | undefined,
  rawBody: string
): boolean {
  if (!secret || !svixId || !svixTimestamp || !svixSignature) {
    return false;
  }

  const timestampNum = parseInt(svixTimestamp, 10);
  if (isNaN(timestampNum) || Math.abs(Date.now() - timestampNum * 1000) > TOLERANCIA_TEMPO_MS) {
    return false;
  }

  const signedContent = `${svixId}.${svixTimestamp}.${rawBody}`;
  const secretBytes = Buffer.from(secret.startsWith('whsec_') ? secret.slice(6) : secret, 'base64');
  
  const computedSignature = createHmac('sha256', secretBytes)
    .update(signedContent)
    .digest('base64');

  const signatures = svixSignature.split(' ');
  for (const sig of signatures) {
    const [version, hash] = sig.split(',');
    if (version === 'v1' && hash) {
      try {
        const hashBuf = Buffer.from(hash, 'base64');
        const computedBuf = Buffer.from(computedSignature, 'base64');
        if (hashBuf.length === computedBuf.length && timingSafeEqual(hashBuf, computedBuf)) {
          return true;
        }
      } catch {
        // Ignora erro
      }
    }
  }

  return false;
}
