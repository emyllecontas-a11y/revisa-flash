// Configurações do FSRS: valores padrão, limites e validação.
import { default_w, FSRSVersion } from 'ts-fsrs';

export const LIMITES = {
  retention: { padrao: 0.9, min: 0.8, max: 0.95 },
  maximum_interval: { padrao: 180, min: 30, max: 365 },
  new: { padrao: 100, min: 0, max: 100 },
  reviews: { padrao: 200, min: 50, max: 500 },
  day_start: { padrao: 4, min: 0, max: 6 },
} as const;

export type FsrsParams = {
  w: number[];
  version: string;
  trained_at: string | null;
  source: 'default' | 'trained';
};

export type FsrsSettings = { [K in keyof typeof LIMITES]: number } & { fsrs_params: FsrsParams };

export function paramsPadrao(): FsrsParams {
  return { w: [...default_w], version: FSRSVersion, trained_at: null, source: 'default' };
}

function validarParams(p: any): FsrsParams {
  const valido =
    Array.isArray(p?.w) && p.w.length === default_w.length && p.w.every((x: unknown) => Number.isFinite(x));
  if (!valido) return paramsPadrao();
  return {
    w: [...p.w],
    version: typeof p.version === 'string' ? p.version : FSRSVersion,
    trained_at: typeof p.trained_at === 'string' ? p.trained_at : null,
    source: p.source === 'trained' ? 'trained' : 'default',
  };
}

/** Limita cada valor à faixa permitida; o que faltar ou for inválido vira o padrão. */
export function normalizarSettings(entrada: any = {}): FsrsSettings {
  const saida: any = {};
  for (const [campo, { padrao, min, max }] of Object.entries(LIMITES)) {
    const v = entrada?.[campo];
    let n = typeof v === 'number' && Number.isFinite(v) ? v : padrao;
    n = Math.min(max, Math.max(min, n));
    saida[campo] = campo === 'retention' ? n : Math.round(n);
  }
  saida.fsrs_params = validarParams(entrada?.fsrs_params);
  return saida;
}
