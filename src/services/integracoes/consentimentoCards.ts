// Chave "Sugerir cards com IA": por usuária e por computador. Desligada por padrão.
export const EVENTO_ACEITE_CARDS = 'revisaflash:ia-cards';

/** Só a Cloudflare recebe o texto para sugerir cards. */
export const PROVEDORES_DE_CARDS = ['cloudflare'];

const chave = (userId: string) => `revisaflash_ia_cards_${userId}`;

const avisar = () => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENTO_ACEITE_CARDS));
};

export function lerAceiteCards(userId: string): boolean {
  try {
    return localStorage.getItem(chave(userId)) === 'sim';
  } catch {
    return false;
  }
}

export function gravarAceiteCards(userId: string, ligada: boolean) {
  try {
    if (ligada) localStorage.setItem(chave(userId), 'sim');
    else localStorage.removeItem(chave(userId));
  } catch {
    // armazenamento indisponível: continua desligada
  }
  avisar();
}
