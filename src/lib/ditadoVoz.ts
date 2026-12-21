// src/lib/ditadoVoz.ts
//
// Lógica pura (sem React, sem navegador) do ditado por voz dos flashcards.
// Fica separada do hook para poder ser testada com vitest.

/** Marcador interno: "a próxima letra começa uma frase nova". Nunca chega ao texto final. */
const FIM_DE_FRASE = "\u0001";

/**
 * Comandos falados que viram pontuação.
 *
 * De propósito NÃO inclui a palavra "ponto" sozinha: em conteúdo de estudo ela
 * aparece muito ("ponto de ossificação", "ponto de corte"). Só as frases
 * completas viram símbolo. A ordem importa: as frases mais longas vêm antes.
 * O 3º item indica se o comando encerra uma frase (próxima letra vira maiúscula).
 */
const COMANDOS: Array<[RegExp, string, boolean]> = [
  [/\s*\bponto de interrogação\b/gi, "?", true],
  [/\s*\bponto de exclamação\b/gi, "!", true],
  [/\s*\bponto e vírgula\b/gi, ";", false],
  [/\s*\bponto final\b/gi, ".", true],
  [/\s*\bdois pontos\b/gi, ":", false],
  [/\s*\bvírgula\b/gi, ",", false],
  [/\s*\b(?:nova linha|próxima linha|novo parágrafo)\b/gi, "\n", true],
];

/**
 * Aplica os comandos de pontuação e limpa os espaços.
 * A pontuação que o próprio reconhecedor já escreveu é mantida como veio.
 */
export function formatarDitado(bruto: string): string {
  let t = bruto;
  for (const [padrao, simbolo, fimDeFrase] of COMANDOS) {
    t = t.replace(padrao, simbolo + (fimDeFrase ? FIM_DE_FRASE : ""));
  }

  // maiúscula na primeira letra depois de um comando que encerra frase
  t = t.replace(
    new RegExp(`${FIM_DE_FRASE}(\\s*)(\\p{Ll})`, "gu"),
    (_m, espaco: string, letra: string) => espaco + letra.toLocaleUpperCase("pt-BR"),
  );
  t = t.split(FIM_DE_FRASE).join("");

  return t
    .replace(/[ \t]{2,}/g, " ") // espaços repetidos
    .replace(/[ \t]+([,.;:!?])/g, "$1") // espaço antes de pontuação
    .replace(/[ \t]*\n[ \t]*/g, "\n"); // espaços em volta de quebra de linha
}

export interface TextoComposto {
  texto: string;
  /** Posição do cursor logo depois do trecho ditado. */
  cursor: number;
}

/**
 * Monta o texto final: `antes` + trecho ditado + `depois`.
 * `antes`/`depois` são o que já estava no campo, dos dois lados do cursor.
 */
export function juntarDitado(antes: string, ditado: string, depois: string): TextoComposto {
  let trecho = formatarDitado(ditado).trim();
  if (!trecho) return { texto: antes + depois, cursor: antes.length };

  const comecaComPontuacao = /^[,.;:!?\n]/.test(trecho);

  // maiúscula no início se o campo está vazio ou a frase anterior acabou
  const anteriorSemEspaco = antes.replace(/[ \t]+$/, "");
  const inicioDeFrase = anteriorSemEspaco === "" || /[.!?\n]$/.test(anteriorSemEspaco);
  if (inicioDeFrase && !comecaComPontuacao) {
    trecho = trecho.charAt(0).toLocaleUpperCase("pt-BR") + trecho.slice(1);
  }

  const precisaEspacoAntes = antes !== "" && !/\s$/.test(antes) && !comecaComPontuacao;
  const precisaEspacoDepois = depois !== "" && !/^[\s,.;:!?]/.test(depois) && !/\s$/.test(trecho);

  const prefixo = antes + (precisaEspacoAntes ? " " : "") + trecho;
  const texto = prefixo + (precisaEspacoDepois ? " " : "") + depois;
  return { texto, cursor: prefixo.length };
}

/** Junta dois pedaços de transcrição com um espaço no meio (quando os dois têm conteúdo). */
export function juntarTranscricoes(a: string, b: string): string {
  const x = a.trim();
  const y = b.trim();
  if (!x) return y;
  if (!y) return x;
  return `${x} ${y}`;
}

/** Traduz o código de erro da Web Speech API para uma mensagem em português. */
export function mensagemErroDitado(codigo: string): string {
  switch (codigo) {
    case "not-allowed":
    case "service-not-allowed":
      return "Permissão do microfone negada. Libere o microfone nas configurações do navegador e tente de novo.";
    case "audio-capture":
      return "Não encontrei nenhum microfone neste aparelho.";
    case "network":
      return "O ditado por voz precisa de internet. Verifique sua conexão.";
    case "no-speech":
      return "Não ouvi nada. Toque no microfone e fale de novo.";
    case "language-not-supported":
      return "O idioma do ditado não é suportado neste navegador.";
    case "nao-suportado":
      return "Ditado por voz não funciona neste navegador. Use Chrome, Edge ou Safari.";
    case "nao-suportado-pontuado":
      return "A pontuação automática não funciona neste navegador. Desligue-a para usar o ditado normal.";
    case "microfone-ocupado":
      return "Não consegui usar o microfone. Ele pode estar em uso por outro aplicativo.";
    case "modelo-falhou":
      return "Não consegui carregar o modelo de voz. Na primeira vez é preciso internet; verifique a conexão e tente de novo.";
    case "audio-falhou":
      return "Não consegui processar o áudio gravado. Tente de novo.";
    default:
      return "Não foi possível usar o ditado por voz agora. Tente de novo.";
  }
}

/** Converte o erro do getUserMedia (permissão, microfone ausente...) em um código de mensagem. */
export function codigoErroMicrofone(erro: unknown): string {
  const nome =
    typeof erro === "object" && erro !== null ? (erro as { name?: string }).name : undefined;
  switch (nome) {
    case "NotAllowedError":
    case "SecurityError":
      return "not-allowed";
    case "NotFoundError":
    case "OverconstrainedError":
      return "audio-capture";
    case "NotReadableError":
    case "AbortError":
      return "microfone-ocupado";
    default:
      return "generico";
  }
}
