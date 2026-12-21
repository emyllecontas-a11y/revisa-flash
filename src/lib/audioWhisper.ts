// src/lib/audioWhisper.ts
//
// Apoio ao ditado com pontuação automática (Whisper rodando no navegador).

/** O Whisper exige áudio mono a 16 kHz. */
export const TAXA_WHISPER = 16000;

/** Gravações menores que isso (em segundos) são ignoradas. */
export const DURACAO_MINIMA_S = 0.5;

/** Volume médio (RMS, 0..1) abaixo do qual consideramos que foi só silêncio. */
export const RMS_MINIMO = 0.004;

export function calcularRms(amostras: Float32Array): number {
  if (amostras.length === 0) return 0;
  let soma = 0;
  for (let i = 0; i < amostras.length; i++) soma += amostras[i] * amostras[i];
  return Math.sqrt(soma / amostras.length);
}

/**
 * Quando recebe silêncio, o Whisper costuma inventar frases. Por isso nem
 * enviamos para o modelo áudio curto demais ou praticamente mudo.
 */
export function pareceSilencio(amostras: Float32Array, taxa: number = TAXA_WHISPER): boolean {
  if (amostras.length / taxa < DURACAO_MINIMA_S) return true;
  return calcularRms(amostras) < RMS_MINIMO;
}

/**
 * Limpa o texto devolvido pelo Whisper: tira espaços sobrando e descarta as
 * "alucinações" mais comuns em português (legendas inventadas, etiquetas de som).
 */
export function limparTextoWhisper(bruto: string): string {
  let t = bruto
    .replace(/legendas?\s+pela\s+comunidade\s+amara\.org\.?/gi, "")
    .replace(/\bamara\.org\b/gi, "");
  t = t.replace(/\s+/g, " ").trim();

  // só uma etiqueta entre colchetes/parênteses, ex.: "[Música]" ou "(aplausos)"
  if (/^[[(][^\])]*[\])]\.?$/.test(t)) return "";
  // frase de despedida típica de vídeo, inventada quando não há fala
  if (/^obrigad[oa] por assistir[.!]*$/i.test(t)) return "";
  return t;
}

type CtorAudio = typeof AudioContext;
type CtorOffline = typeof OfflineAudioContext;

/**
 * Converte a gravação do MediaRecorder (webm/opus no Chrome, mp4/aac no Safari)
 * para o formato do Whisper: Float32 mono a 16 kHz.
 */
export async function blobParaAudio16kMono(blob: Blob): Promise<Float32Array> {
  const w = window as unknown as {
    AudioContext?: CtorAudio;
    webkitAudioContext?: CtorAudio;
    OfflineAudioContext?: CtorOffline;
    webkitOfflineAudioContext?: CtorOffline;
  };
  const Audio = w.AudioContext ?? w.webkitAudioContext;
  const Offline = w.OfflineAudioContext ?? w.webkitOfflineAudioContext;
  if (!Audio || !Offline) throw new Error("audio-nao-suportado");

  const ctx = new Audio();
  try {
    const decodificado = await ctx.decodeAudioData(await blob.arrayBuffer());
    const quadros = Math.max(1, Math.ceil(decodificado.duration * TAXA_WHISPER));
    const offline = new Offline(1, quadros, TAXA_WHISPER); // 1 canal: o navegador mistura os canais
    const fonte = offline.createBufferSource();
    fonte.buffer = decodificado;
    fonte.connect(offline.destination);
    fonte.start();
    const renderizado = await offline.startRendering();
    return renderizado.getChannelData(0).slice();
  } finally {
    ctx.close().catch(() => {});
  }
}
