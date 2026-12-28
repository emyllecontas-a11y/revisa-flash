// Resposta falada (SpeechSynthesis) em português do Brasil.
let pedido = 0;

const CHAVE_VOZ = 'rf_assistente_voz';
const CHAVE_VELOCIDADE = 'rf_assistente_velocidade';
export const VELOCIDADES = [
  { valor: 0.8, nome: 'Devagar' },
  { valor: 1, nome: 'Normal' },
  { valor: 1.2, nome: 'Rápida' },
  { valor: 1.5, nome: 'Muito rápida' },
];

function ler(chave: string): string | null {
  try {
    return localStorage.getItem(chave);
  } catch {
    return null;
  }
}

function gravar(chave: string, valor: string) {
  try {
    localStorage.setItem(chave, valor);
  } catch {
    // vale o padrão
  }
}

export function preferenciaDeVoz() {
  const velocidade = Number(ler(CHAVE_VELOCIDADE));
  return { voz: ler(CHAVE_VOZ) ?? '', velocidade: VELOCIDADES.some((v) => v.valor === velocidade) ? velocidade : 1 };
}
export const escolherVoz = (nome: string) => gravar(CHAVE_VOZ, nome);
export const escolherVelocidade = (valor: number) => gravar(CHAVE_VELOCIDADE, String(valor));

/** Só vozes em português (do Brasil primeiro). */
export function vozesEmPortugues(vozes: SpeechSynthesisVoice[]): SpeechSynthesisVoice[] {
  const lingua = (v: SpeechSynthesisVoice) => v.lang.replace('_', '-').toLowerCase();
  return vozes
    .filter((v) => lingua(v).startsWith('pt'))
    .sort((a, b) => Number(lingua(b) === 'pt-br') - Number(lingua(a) === 'pt-br') || a.name.localeCompare(b.name));
}

export function calar(): void {
  pedido++;
  window.speechSynthesis?.cancel();
}

export function falar(texto: string): void {
  const sintese = window.speechSynthesis;
  if (!sintese || !texto) return;
  calar();
  const meu = pedido;
  const agora = () => {
    if (meu !== pedido) return;
    const fala = new SpeechSynthesisUtterance(texto);
    fala.lang = 'pt-BR';
    const preferida = preferenciaDeVoz();
    const vozes = vozesEmPortugues(sintese.getVoices());
    // Se a voz escolhida sumir do computador, volta para a primeira do Brasil
    const voz = vozes.find((v) => v.name === preferida.voz) ?? vozes.find((v) => v.lang.replace('_', '-') === 'pt-BR');
    if (voz) {
      fala.voice = voz;
      fala.lang = voz.lang;
    }
    fala.rate = preferida.velocidade;
    sintese.speak(fala);
  };
  if (sintese.getVoices().length) return agora();
  // No Chrome a lista de vozes chega depois
  sintese.addEventListener('voiceschanged', agora, { once: true });
}
