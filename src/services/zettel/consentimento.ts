// Aceite para enviar anotações à IA: por usuária e por computador. Desligado por padrão.
export const EVENTO_ACEITE = 'revisaflash:ia-notas';

const chave = (userId: string) => `revisaflash_ia_notas_${userId}`;
const chavePausa = (userId: string) => `revisaflash_ia_notas_pausa_${userId}`;

const avisar = () => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENTO_ACEITE));
};

/** Provedores que a usuária aceitou. Lista vazia = IA desligada. */
export function lerAceite(userId: string): string[] {
  try {
    const valor = JSON.parse(localStorage.getItem(chave(userId)) ?? '[]');
    return Array.isArray(valor) ? valor.filter((v) => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export function gravarAceite(userId: string, provedores: string[]) {
  try {
    localStorage.setItem(chave(userId), JSON.stringify(provedores));
  } catch {
    // armazenamento indisponível: continua desligada
  }
  avisar();
}

export function removerAceite(userId: string) {
  try {
    localStorage.removeItem(chave(userId));
  } catch {
    // nada a fazer
  }
  avisar();
}

/** Há provedor ativo que ela ainda não aceitou? */
export const listaAumentou = (ativos: string[], aceitos: string[]) => ativos.some((p) => !aceitos.includes(p));

/** Depois de "limite diário", não insiste até a virada do dia (UTC). */
export function pausarAteAmanha(userId: string, agora = Date.now(), de = '') {
  const d = new Date(agora);
  const liberaEm = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  try {
    localStorage.setItem(chavePausa(userId) + de, String(liberaEm));
  } catch {
    // sem armazenamento: o servidor continua barrando
  }
}

export function emPausa(userId: string, agora = Date.now(), de = ''): boolean {
  try {
    return Number(localStorage.getItem(chavePausa(userId) + de)) > agora;
  } catch {
    return false;
  }
}
