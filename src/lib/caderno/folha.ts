// Converte o texto do caderno em HTML para editar, e a folha editada de volta em texto.
import { marked } from 'marked';

/** O que se usa de um nó da tela. Permite testar sem navegador. */
export interface No {
  nodeType: number;
  nodeName: string;
  textContent: string | null;
  childNodes: ArrayLike<No>;
  getAttribute?: (nome: string) => string | null;
}

/** HTML escrito no texto aparece como letras, nunca como código. Links e imagens não são criados. */
export function paraHtml(texto: string): string {
  const seguro = texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/!?\[([^\]]*)\]\(/g, '\\[$1\\](');
  const html = marked.parse(seguro, { async: false, breaks: true }) as string;
  return html
    .replace(/<\/?(a|img)\b[^>]*>/gi, '')
    .replace(/⟦img:(data:image\/jpeg;base64,[A-Za-z0-9+/=]+)⟧/g, '<img src="$1" style="max-width:100%">')
    .replace(/⟦(#[0-9a-f]{6}):([^⟦⟧]*)⟧/g, '<font color="$1">$2</font>');
}

const filhos = (no: No) => Array.from(no.childNodes);
const BLOCOS = new Set(['H1', 'H2', 'H3', 'H4', 'P', 'DIV', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE']);

function cercar(miolo: string, marca: string) {
  const [, antes, meio, depois] = /^(\s*)([\s\S]*?)(\s*)$/.exec(miolo)!;
  return meio ? `${antes}${marca}${meio}${marca}${depois}` : miolo;
}

function emLinha(no: No): string {
  if (no.nodeType === 3) return (no.textContent ?? '').replace(/\u00a0/g, ' ').replace(/\n/g, ' ').replace(/\*/g, '\\*');
  if (no.nodeName === 'BR') return '\n';
  if (no.nodeName === 'IMG') {
    const src = no.getAttribute?.('src') ?? '';
    return src.startsWith('data:image/') ? `⟦img:${src}⟧` : '';
  }
  const miolo = filhos(no).map(emLinha).join('');
  const cor = no.nodeName === 'FONT' ? no.getAttribute?.('color') : null;
  if (cor && miolo.trim()) return `⟦${cor.toLowerCase()}:${miolo}⟧`;
  if (no.nodeName === 'STRONG' || no.nodeName === 'B') return cercar(miolo, '**');
  if (no.nodeName === 'EM' || no.nodeName === 'I') return cercar(miolo, '*');
  return miolo;
}

function lista(no: No, recuo: string): string {
  let numero = 0;
  const linhas: string[] = [];
  for (const item of filhos(no)) {
    // O navegador às vezes coloca a sublista solta, fora do item
    if (item.nodeName === 'UL' || item.nodeName === 'OL') {
      linhas.push(lista(item, `${recuo}   `));
      continue;
    }
    if (item.nodeName !== 'LI') continue;
    const marcador = no.nodeName === 'OL' ? `${++numero}.` : '-';
    const proprio = filhos(item).filter((f) => f.nodeName !== 'UL' && f.nodeName !== 'OL');
    const texto = proprio.map(emLinha).join('').trim().replace(/\n+/g, ' ');
    if (texto) linhas.push(`${recuo}${marcador} ${texto}`);
    for (const sub of filhos(item)) {
      if (sub.nodeName === 'UL' || sub.nodeName === 'OL') linhas.push(lista(sub, `${recuo}   `));
    }
  }
  return linhas.filter(Boolean).join('\n');
}

function blocos(no: No): string[] {
  const saida: string[] = [];
  let solto = '';
  const fechar = () => {
    if (solto.trim()) saida.push(solto.trim());
    solto = '';
  };
  for (const f of filhos(no)) {
    if (!BLOCOS.has(f.nodeName)) {
      solto += emLinha(f);
      continue;
    }
    fechar();
    const nivel = /^H([1-4])$/.exec(f.nodeName)?.[1];
    if (nivel) {
      const titulo = filhos(f).map(emLinha).join('').replace(/(?<!\\)\*\*/g, '').trim().replace(/\n+/g, ' ');
      if (titulo) saida.push(`${'#'.repeat(Math.max(2, Number(nivel)))} ${titulo}`);
    } else if (f.nodeName === 'UL' || f.nodeName === 'OL') {
      const l = lista(f, '');
      if (l) saida.push(l);
    } else {
      saida.push(...blocos(f));
    }
  }
  fechar();
  return saida;
}

export const paraTexto = (folha: No) => blocos(folha).join('\n\n');

const ehFinal = (titulo: string) => /atenção|dúvida/i.test(titulo);
const ITEM = /^\s*(-|\*|\d+\.)\s/;

/** Acrescenta a parte nova sem apagar nem reescrever o que já está no caderno. */
export function acrescentar(atual: string, novo: string): string {
  const linhas = atual.trimEnd() ? atual.trimEnd().split('\n') : [];
  const tituloDe = (l: string) => /^##\s+(.+)$/.exec(l.trim())?.[1]?.trim().toLocaleLowerCase('pt-BR');
  for (const bloco of novo.split(/^(?=##\s)/m).filter((b) => b.trim())) {
    const [primeira, ...resto] = bloco.trim().split('\n');
    const titulo = tituloDe(primeira);
    const corpo = (titulo ? resto : [primeira, ...resto]).join('\n').trim().split('\n');
    let fim = -1;
    const inicio = titulo ? linhas.findIndex((l) => tituloDe(l) === titulo) : -1;
    if (inicio >= 0) {
      fim = linhas.findIndex((l, i) => i > inicio && tituloDe(l) !== undefined);
      if (fim < 0) fim = linhas.length;
      while (fim > inicio + 1 && !linhas[fim - 1].trim()) fim--;
      const junto = ITEM.test(linhas[fim - 1]) && ITEM.test(corpo[0]);
      linhas.splice(fim, 0, ...(junto ? [] : ['']), ...corpo);
      continue;
    }
    // Bloco novo entra antes de "Atenção" e "Dúvidas"
    const finais = titulo && !ehFinal(titulo) ? linhas.findIndex((l) => ehFinal(tituloDe(l) ?? '')) : -1;
    const inteiro = bloco.trim().split('\n');
    if (finais >= 0) linhas.splice(finais, 0, ...inteiro, '');
    else linhas.push(...(linhas.length ? [''] : []), ...inteiro);
  }
  return linhas.join('\n');
}

const QUEBRA = '⟦pagina⟧';

/** Divide o caderno em páginas: nas quebras salvas e quando passa de ~26 linhas. */
export function paginar(texto: string): string[] {
  return texto.split(QUEBRA).flatMap((parte) => {
    const paginas: string[][] = [[]];
    let linhas = 0;
    for (const bloco of parte.trim().split(/\n{2,}/)) {
      const tamanho = bloco.split('\n').reduce((s, l) => s + (l.startsWith('⟦img:') ? 10 : Math.ceil(l.length / 60) || 1), 1);
      if (linhas && linhas + tamanho > 26) {
        paginas.push([]);
        linhas = 0;
      }
      paginas[paginas.length - 1].push(bloco);
      linhas += tamanho;
    }
    return paginas.map((p) => p.join('\n\n'));
  });
}

export const juntarPaginas = (paginas: string[]) => paginas.join(`\n\n${QUEBRA}\n\n`);
