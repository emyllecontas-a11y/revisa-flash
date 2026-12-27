// src/lib/textoHtml.ts
// Transforma enunciados com HTML ("<p><strong>...") em texto limpo para prévias e campos de edição.

export function textoSimples(html: string | null | undefined): string {
  if (!html) return '';
  const comQuebras = html
    .replace(/\[IMAGEM:[^\]]*\]/gi, ' [imagem] ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n');
  // Só trata como HTML o que parece tag de verdade ("x < 5" continua intacto)
  const semTags = comQuebras.replace(/<\/?[a-z][^>]*>/gi, '');
  // Decodifica entidades (&nbsp; &aacute; &quot; ...)
  const area = typeof document !== 'undefined' ? document.createElement('textarea') : null;
  let texto = semTags;
  if (area) {
    area.innerHTML = semTags;
    texto = area.value;
  }
  return texto
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}
