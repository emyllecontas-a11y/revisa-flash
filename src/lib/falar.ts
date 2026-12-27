// Resposta falada (SpeechSynthesis) em português do Brasil.
let pedido = 0;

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
    const voz = sintese.getVoices().find((v) => v.lang.replace('_', '-') === 'pt-BR');
    if (voz) fala.voice = voz;
    sintese.speak(fala);
  };
  if (sintese.getVoices().length) return agora();
  // No Chrome a lista de vozes chega depois
  sintese.addEventListener('voiceschanged', agora, { once: true });
}
