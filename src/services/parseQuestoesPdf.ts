// src/services/parseQuestoesPdf.ts
//
// Parser de PDFs de questões (Estratégia Concursos) -> JSON do RevisaFlash.
//
// ESTRATÉGIA:
//  1. Gabarito primeiro (fim do PDF), com texto já normalizado.
//  2. "LISTA DE QUESTÕES" é a fonte da verdade de enunciado e alternativas.
//  3. "QUESTÕES COMENTADAS" só serve para o comentário, achado por ÂNCORA de texto.
//  4. Fallback: se não houver LISTA, corta por marcadores.

import type {
  ListaImport,
  QuestaoImportLista,
  AlternativaLista,
} from '@/lib/listas-types';

export interface ParseResult extends ListaImport {
  warnings: string[];
}

type Gab =
  | { tipo: 'letra'; letra: string }
  | { tipo: 'ce'; correta: boolean }
  | { tipo: 'anulada' };

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

/* ------------------------------ Gabarito ------------------------------ */

// Uma entrada de gabarito: "12. LETRA C", "13. INCORRETA", "53. VERDADEIRO", "9. ANULADA"...
const RE_ENTRADA_GAB =
  /(?<!\d)(\d{1,3})\s*[.\-–)]\s*(?:LETRA\s*[A-E](?![A-Za-z])|INCORRETA|CORRETA|ERRADO|ERRADA|CERTO|CERTA|ANULADA|ANULADO|VERDADEIRO|FALSO)(?![A-Za-z])/gi;

/**
 * Entradas de gabarito que vêm coladas logo ANTES de `inicio` (distância <= 200 caracteres entre
 * uma e outra) fazem parte do mesmo gabarito. Isso protege contra o cabeçalho "GABARITO" aparecer
 * fora de ordem no texto extraído (ex.: título no meio da lista, ou título sem a letra "G").
 */
function ampliarGabaritoParaTras(t: string, inicio: number): number {
  const antes = t.slice(0, inicio);
  const ms = [...antes.matchAll(new RegExp(RE_ENTRADA_GAB.source, 'gi'))];
  let cur = inicio;
  for (let i = ms.length - 1; i >= 0; i--) {
    const fim = ms[i].index! + ms[i][0].length;
    if (cur - fim <= 200) cur = ms[i].index!;
    else break;
  }
  return cur;
}

function findGabaritoStart(t: string): number {
  const re = /GABARITO/gi;
  let best = -1;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    const tail = t.slice(m.index + 8, m.index + 8 + 60);
    // O gabarito pode vir em 2 colunas (ex.: "47. LETRA C 1. LETRA E 48. ..."), então o
    // primeiro item não é necessariamente o 1. Basta "GABARITO" seguido de "N. LETRA/CERTO/...".
    if (/^\W*\d{1,3}\s*[.\-–)]\s*(LETRA|CORRETA|INCORRETA|CERTO|ERRADO|CERTA|ERRADA|ANULAD[AO]|VERDADEIRO|FALSO)/i.test(tail)) {
      best = m.index;
    }
  }
  if (best >= 0) return ampliarGabaritoParaTras(t, best);

  // Sem cabeçalho (ex.: "ABARITO" sem o G): usa o último aglomerado de entradas "N. LETRA X".
  const todas = [...t.matchAll(new RegExp(RE_ENTRADA_GAB.source, 'gi'))];
  if (todas.length >= 5) {
    const ult = todas[todas.length - 1];
    const ini = ampliarGabaritoParaTras(t, ult.index!);
    const qtd = todas.filter((x) => x.index! >= ini).length;
    if (qtd >= 5) return ini;
  }
  return -1;
}

function parseGabarito(block: string): Map<number, Gab> {
  const out = new Map<number, Gab>();
  const toGab = (letra: string | undefined, palavra: string | undefined): Gab => {
    if (letra) return { tipo: 'letra', letra: letra.toUpperCase() };
    const w = (palavra ?? '').toUpperCase();
    if (w === 'ANULADA' || w === 'ANULADO') return { tipo: 'anulada' };
    return { tipo: 'ce', correta: w === 'CORRETA' || w === 'CERTO' || w === 'CERTA' || w === 'VERDADEIRO' };
  };
  // Três formas, em ordem de leitura:
  //  1) "N. LETRA X" / "N. CORRETA"  (par normal)
  //  2) "N" sozinho  -> entra numa fila (tabelas em que o número e a resposta ficam em linhas diferentes)
  //  3) "LETRA X" sem número -> responde ao primeiro número da fila
  const re =
    /(?<!\d)(\d{1,3})\s*[.\-–)]\s*(?:LETRA\s*([A-E])(?![A-Za-z])|(INCORRETA|CORRETA|ERRADO|ERRADA|CERTO|CERTA|ANULADA|ANULADO|VERDADEIRO|FALSO)(?![A-Za-z]))|(?<![\d.])(\d{1,3})(?![\d.\-–)])|(?:LETRA\s*([A-E])(?![A-Za-z])|\b(INCORRETA|CORRETA|ERRADO|ERRADA|CERTO|CERTA|ANULADA|ANULADO|VERDADEIRO|FALSO)(?![A-Za-z]))/gi;
  const fila: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(block))) {
    if (m[1]) {
      const n = Number(m[1]);
      if (!out.has(n)) out.set(n, toGab(m[2], m[3]));
    } else if (m[4]) {
      fila.push(Number(m[4]));
    } else if (fila.length) {
      const n = fila.shift()!;
      if (!out.has(n)) out.set(n, toGab(m[5], m[6]));
    }
  }
  return out;
}

/* ------------------------------ Seções ------------------------------ */

function lastHeading(
  t: string,
  re: RegExp,
  before: number
): { index: number; end: number } | null {
  const g = new RegExp(re.source, 'g');
  let last: { index: number; end: number } | null = null;
  let m: RegExpExecArray | null;
  while ((m = g.exec(t)) && m.index < before) {
    last = { index: m.index, end: m.index + m[0].length };
  }
  return last;
}

/* ------------------------------ Questões ------------------------------ */

interface Raw {
  numero: number;
  enunciado: string;
  alternativas: { letra: string; texto: string }[];
  comentarioInline?: string | null;
}

const COMMENT_MARKERS: RegExp[] = [
  /Coment[áa]rios?\s*:/i,
  /Nesse tipo de quest[ãa]o/i,
  /Vamos analisar/i,
  /Gabarito\s*:/i,
  /Resolu[çc][ãa]o\s*:/i,
  /(?:^|\s)(?:Item|Quest[ãa]o|Alternativa|Afirmativa|Assertiva)\s+(?:correto|correta|incorreto|incorreta|certo|errado|certa|errada)\b/i,
  /\bA quest[ãa]o (?:trata|cobra|exige|pede|aborda|envolve)/i,
];

function cutAtMarker(s: string): { texto: string; comentario: string | null } {
  let best = -1;
  for (const re of COMMENT_MARKERS) {
    const m = re.exec(s);
    if (m && (best === -1 || m.index < best)) best = m.index;
  }
  if (best <= 0) return { texto: s, comentario: null };
  return { texto: s.slice(0, best).trim(), comentario: s.slice(best).trim() };
}

function splitByNumber(
  t: string,
  max: number,
  warnings?: string[]
): { n: number; body: string }[] {
  const starts: { n: number; idx: number; end: number }[] = [];
  let cursor = 0;
  let falhasSeguidas = 0;
  const puladas: number[] = [];
  for (let n = 1; n <= max; n++) {
    let m: RegExpExecArray | null = null;
    // 1º: número seguido do cabeçalho da questão ("(BANCA / ano)" ou "FGV / BANCA / ano"). Isso evita
    //     confundir alternativas numéricas ("A) 2. B) 3. C) 4.") com o número de outra questão.
    const cabecalho =
      '(?=\\((?:[^()]|\\([^()]*\\)){0,140}?\\/\\s*\\d{4}|[A-ZÁÉÍÓÚÂÊÔÃÕÇ]{2,}\\b[^()\\n]{0,100}?\\/\\s*\\d{4})';
    for (const lookahead of [cabecalho, '(?=[("“A-ZÁÉÍÓÚÂÊÔÃÕÇ])', '(?=\\S)']) {
      const re = new RegExp(`(?<![\\w.,/§-])${n}\\s*\\.\\s*${lookahead}`, 'g');
      re.lastIndex = cursor;
      m = re.exec(t);
      if (m) break;
    }
    if (!m) {
      // Não para na primeira questão que falhar: tenta as seguintes. Só desiste depois de
      // 3 números seguidos sem aparecer (fim real da lista).
      falhasSeguidas++;
      puladas.push(n);
      if (falhasSeguidas >= 3) break;
      continue;
    }
    falhasSeguidas = 0;
    starts.push({ n, idx: m.index, end: m.index + m[0].length });
    cursor = m.index + m[0].length;
  }
  // Só avisa buracos no MEIO da lista; números pulados no fim são o fim normal.
  const ultimo = starts.length ? starts[starts.length - 1].n : 0;
  if (warnings)
    for (const n of puladas)
      if (n < ultimo) warnings.push(`Q${n}: não encontrei o início desta questão no texto; ela NÃO foi importada.`);
  return starts.map((s, i) => ({
    n: s.n,
    body: t
      .slice(s.end, i + 1 < starts.length ? starts[i + 1].idx : t.length)
      .trim(),
  }));
}

function splitAlternativas(
  body: string,
  avisos?: string[],
  numero?: number
): {
  enunciado: string;
  alts: { letra: string; texto: string }[];
} {
  // Tenta primeiro "A) B) C)"; se não achar, aceita minúsculas "a) b) c)" (alguns PDFs usam).
  let ajustou = false;
  const achar = (minuscula: boolean) => {
    const marks: { letra: string; idx: number; end: number }[] = [];
    let cursor = 0;
    const ordem = ['A', 'B', 'C', 'D', 'E'];
    for (const letra of ordem) {
      const l = minuscula ? letra.toLowerCase() : letra;
      const re = new RegExp(`(?:^|\\s)\\(?${l}\\s*\\)\\s*`, 'g');
      re.lastIndex = cursor;
      let m = re.exec(body);
      if (!m && marks.length >= 2) {
        // O PDF às vezes tem letra repetida ou faltando (ex.: "A) B) D) D)"). Se a letra esperada
        // não existe, aceita o PRÓXIMO marcador "X)" (de letra já usada ou posterior) como se fosse
        // a esperada, em vez de parar e perder as alternativas seguintes.
        const reQualquer = new RegExp(`(?:^|\\s)\\(?([${minuscula ? 'a-e' : 'A-E'}])\\s*\\)\\s*`, 'g');
        reQualquer.lastIndex = cursor;
        const alt = reQualquer.exec(body);
        if (alt) {
          const li = ordem.indexOf(alt[1].toUpperCase());
          if (li >= ordem.indexOf(letra) || li < marks.length) {
            m = alt;
            ajustou = true;
          }
        }
      }
      if (!m) break;
      marks.push({ letra, idx: m.index, end: m.index + m[0].length });
      cursor = m.index + m[0].length;
    }
    return marks;
  };
  let marks = achar(false);
  if (marks.length < 2) marks = achar(true);
  if (marks.length < 2) return { enunciado: clean(body), alts: [] };
  if (ajustou && avisos)
    avisos.push(
      `Q${numero ?? '?'}: o PDF tem letra de alternativa repetida ou faltando; reajustei A-${marks[marks.length - 1].letra}. Confira.`
    );
  return {
    enunciado: clean(body.slice(0, marks[0].idx)),
    alts: marks.map((mk, i) => ({
      letra: mk.letra,
      texto: clean(
        body.slice(mk.end, i + 1 < marks.length ? marks[i + 1].idx : body.length)
      ),
    })),
  };
}

/* --------------------- Alinhamento por âncora --------------------- */

function norm(s: string): { n: string; map: number[] } {
  let n = '';
  const map: number[] = [];
  for (let i = 0; i < s.length; i++) {
    const d = s[i].normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    for (const ch of d) {
      if (/[a-z0-9]/.test(ch)) {
        n += ch;
        map.push(i);
      }
    }
  }
  return { n, map };
}

function attachComments(
  raws: Raw[],
  com: string,
  warnings: string[]
): Map<number, string | null> {
  const out = new Map<number, string | null>();
  const { n: N, map } = norm(com);

  const starts: (number | null)[] = [];
  let cursor = 0;
  for (const r of raws) {
    // A linha "(FGV / BANCA / ano)" pode mudar entre as seções (ex.: "CGM BELO HORIZONTE" x
    // "CGM de Belo Horizonte"); âncora no texto que vem DEPOIS dela.
    const semCabecalho = r.enunciado.replace(/^\s*\(?\s*FGV\b.{0,90}?\/\s*\d{4}\s*\)?\s*/i, '');
    const nSem = norm(semCabecalho).n;
    const full = nSem.length >= 12 ? nSem : norm(r.enunciado).n;
    let idx = -1;
    for (const len of [40, 25, 14]) {
      const a = full.slice(0, len);
      if (a.length < 8) break;
      idx = N.indexOf(a, cursor);
      if (idx >= 0) break;
    }
    if (idx < 0) {
      starts.push(null);
      warnings.push(`Q${r.numero}: não localizei a questão na seção comentada.`);
    } else {
      starts.push(idx);
      cursor = idx + 1;
    }
  }

  raws.forEach((r, i) => {
    const s = starts[i];
    if (s == null) {
      out.set(r.numero, null);
      return;
    }
    const nextStart = starts.slice(i + 1).find((x) => x != null) ?? N.length;
    const fullStmt = [
      r.enunciado,
      ...r.alternativas.map((a) => `${a.letra}) ${a.texto}`),
    ].join(' ');
    const tailNorm = norm(fullStmt).n;
    const expectedEnd = s + tailNorm.length;
    let endNormIdx = -1;
    for (const len of [30, 18]) {
      const a = tailNorm.slice(-len);
      if (a.length < 8) break;
      const from = Math.max(s, expectedEnd - 80);
      const at = N.indexOf(a, from);
      if (at >= 0 && at < nextStart && at + a.length <= expectedEnd + 120) {
        endNormIdx = at + a.length;
        break;
      }
    }
    let blockEndOrig = nextStart < N.length ? map[nextStart] : com.length;
    // A âncora da próxima questão começa DEPOIS do número e do cabeçalho "(FGV / banca / ano)".
    // Recua até o número da próxima questão para esse pedaço não entrar no comentário atual.
    const jProx = starts.findIndex((x, j) => j > i && x != null);
    if (jProx >= 0 && nextStart < N.length) {
      const ini = Math.max(0, blockEndOrig - 320);
      const janela = com.slice(ini, blockEndOrig);
      const reNum = new RegExp(`(?:^|\\s)${raws[jProx].numero}\\s*\\.\\s`, 'g');
      let ult = -1;
      let mm: RegExpExecArray | null;
      while ((mm = reNum.exec(janela))) ult = mm.index;
      if (ult >= 0) blockEndOrig = ini + ult;
    }
    let comment: string | null = null;
    if (endNormIdx >= 0) {
      const startOrig =
        endNormIdx - 1 < map.length ? map[endNormIdx - 1] + 1 : com.length;
      comment = com
        .slice(startOrig, blockEndOrig)
        .replace(/^[\s.;:!?)\]”"»’']+/, '')
        .replace(/\s*\b\d{1,3}\s*\.\s*[("“\s]*$/, '')
        .trim();
    } else {
      const block = com.slice(map[s], blockEndOrig);
      const cut = cutAtMarker(block);
      comment = cut.comentario;
      warnings.push(
        `Q${r.numero}: fim do enunciado não encontrado; comentário cortado por marcador${
          cut.comentario ? '' : ' (nenhum achado)'
        }.`
      );
    }
    comment = comment
      ? clean(comment.replace(/^Coment[áa]rios?\s*:?\s*/i, ''))
      : null;
    out.set(r.numero, comment || null);
  });
  return out;
}

/* ------------------------------ stripNoise ------------------------------ */

// Fonte Symbol (Word/PDF): os símbolos saem em caracteres de "área privada" (U+F0xx), que aparecem
// em branco na tela. Troca pelos símbolos reais (importante em Raciocínio Lógico e Matemática).
const SIMBOLOS_SYMBOL: Record<string, string> = {
  '\uF0AB': '↔', '\uF0AC': '←', '\uF0AD': '↑', '\uF0AE': '→', '\uF0AF': '↓',
  '\uF0D8': '¬', '\uF0D9': '∧', '\uF0DA': '∨', '\uF0DB': '⇔', '\uF0DC': '⇐', '\uF0DE': '⇒',
  '\uF0B1': '±', '\uF0B3': '≥', '\uF0A3': '≤', '\uF0B4': '×', '\uF0B8': '÷', '\uF0B9': '≠',
  '\uF0BA': '≡', '\uF0BB': '≈', '\uF0A5': '∞', '\uF0C7': '∩', '\uF0C8': '∪', '\uF0CE': '∈',
  '\uF0CF': '∉', '\uF0CC': '⊂', '\uF0CD': '⊆', '\uF0D6': '√', '\uF0B7': '•', '\uF0B0': '°',
};

export function stripNoise(raw: string): string {
  const lines = raw
    .replace(/[\uF0A3-\uF0DE]/g, (c) => SIMBOLOS_SYMBOL[c] ?? c)
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/==\w+==/g, '')
    .split(/\r?\n/)
    .map((l) => l.trim());
  const key = (l: string) => l.replace(/\s+/g, ' ').replace(/\d+/g, '#');
  const freq = new Map<string, number>();
  for (const l of lines) if (l) freq.set(key(l), (freq.get(key(l)) ?? 0) + 1);
  // Cabeçalho/rodapé repete em (quase) TODA página. Já uma questão pode aparecer repetida
  // (ex.: Q1 e Q2 idênticas, nas seções COMENTADAS e LISTA = 4+ vezes) e NÃO é ruído.
  // As páginas chegam separadas por linha em branco.
  const paginas = Math.max(1, raw.split(/\r?\n\s*\r?\n/).length);
  const limiarRepeticao = Math.max(6, Math.ceil(paginas * 0.4));
  const keep = (l: string) => {
    if (!l) return false;
    if (/estrategiaconcursos\.com\.br/i.test(l)) return false;
    if (/^\d{11}\s*-\s*\S/.test(l)) return false;
    if (/^Aula\s+\d+$/i.test(l)) return false;
    if (/^Equipe\s.+Estrat[ée]gia Concursos/i.test(l)) return false;
    const structural = /^(?:\d{1,3}\s*\.|\(?[A-E]\s*\))/.test(l);
    if (!structural && l.length < 120 && (freq.get(key(l)) ?? 0) >= limiarRepeticao) return false;
    return true;
  };
  return lines.filter(keep).join('\n');
}

function montarQuestoes(
  raws: Raw[],
  comments: Map<number, string | null>,
  gab: Map<number, Gab>,
  areaPadrao: string,
  warnings: string[]
): QuestaoImportLista[] {
  return raws.map((r) => {
    const g = gab.get(r.numero);
    const com = comments.get(r.numero) ?? null;
    if (g?.tipo === 'anulada') warnings.push(`Q${r.numero}: questão ANULADA pela banca; sem alternativa correta.`);
    const isCE = g ? g.tipo === 'ce' : r.alternativas.length < 2;

    if (isCE) {
      if (r.alternativas.length)
        warnings.push(`Q${r.numero}: gabarito é certo/errado mas há alternativas A-E; confira.`);
      if (!g)
        warnings.push(`Q${r.numero}: SEM GABARITO reconhecido (formato diferente no PDF?). Deixei como "incorreta" só para não ficar em branco; REVISE esta questão.`);
      const enun = r.alternativas.length
        ? clean(
            `${r.enunciado} ${r.alternativas
              .map((a) => `${a.letra}) ${a.texto}`)
              .join(' ')}`
          )
        : r.enunciado;
      return {
        numero: r.numero,
        tipo: 'certo_errado' as const,
        enunciado: enun,
        area: areaPadrao,
        comentario_geral: com ?? undefined,
        correta: g?.tipo === 'ce' ? g.correta : false,
      };
    }

    if (r.alternativas.length < 2)
      warnings.push(`Q${r.numero}: gabarito é letra mas não achei alternativas.`);
    const letra = g?.tipo === 'letra' ? g.letra : null;
    if (!letra && g?.tipo !== 'anulada') warnings.push(`Q${r.numero}: sem gabarito.`);
    else if (letra && !r.alternativas.some((a) => a.letra === letra))
      warnings.push(`Q${r.numero}: gabarito ${letra} não existe nas alternativas.`);

    const alternativas: AlternativaLista[] = r.alternativas.map((a) => ({
      letra: a.letra as AlternativaLista['letra'],
      texto: a.texto,
      correta: a.letra === letra,
      comentario: null,
    }));

    return {
      numero: r.numero,
      tipo: 'multipla_escolha' as const,
      enunciado: r.enunciado,
      area: areaPadrao,
      comentario_geral: com ?? undefined,
      alternativas,
    };
  });
}

/* ------------------------- PDF com vários tópicos ------------------------- */
// Alguns PDFs reúnem vários tópicos (Substantivo, Adjetivo, Advérbio...). Cada tópico tem a sua
// seção QUESTÕES COMENTADAS, a sua LISTA DE QUESTÕES e o seu GABARITO, e a numeração recomeça em 1.

function titulosDaSecao(t: string, fim: number): string {
  const trecho = t.slice(fim, fim + 160);
  const m = trecho.match(/^\s*[-–:]\s*([A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-ZÁÉÍÓÚÂÊÔÃÕÇ ,/&–-]*?)\s+(?=\d{1,3}\s*\.\s)/);
  if (!m) return '';
  const partes = m[1].trim().split(/\s+[-–]\s+/);
  if (partes.length > 1) partes.pop(); // tira a banca ("- MULTIBANCAS", "- FGV")
  return partes
    .join(' - ')
    .toLowerCase()
    .split(/\s+/)
    .map((p) => (p.length > 2 ? p.charAt(0).toUpperCase() + p.slice(1) : p))
    .join(' ');
}

/** Gabarito escrito dentro do comentário ("Gabarito letra B.", "Gabarito: Errado."). */
function gabaritoDoComentario(c: string | null | undefined): Gab | null {
  if (!c) return null;
  const todos = [
    ...c.matchAll(/Gabarito\s*(?:oficial\s*)?[:.]?\s*(?:letra\s*)?([A-E])(?![A-Za-zÀ-ú])/gi),
  ];
  if (todos.length) return { tipo: 'letra', letra: todos[todos.length - 1][1].toUpperCase() };
  const ce = [...c.matchAll(/Gabarito\s*[:.]?\s*(Certo|Certa|Errado|Errada|Correto|Correta|Incorreto|Incorreta)\b/gi)];
  if (ce.length) {
    const w = ce[ce.length - 1][1].toLowerCase();
    return { tipo: 'ce', correta: /^(certo|certa|correto|correta)$/.test(w) };
  }
  return null;
}

/** Extrai questões direto da seção COMENTADAS (enunciado + alternativas + comentário + gabarito do comentário). */
function extrairSoDeComentadas(
  txt: string,
  warnings: string[]
): { raws: Raw[]; comments: Map<number, string | null>; gab: Map<number, Gab> } {
  const gab = new Map<number, Gab>();
  const raws: Raw[] = splitByNumber(txt, 300, warnings).map(({ n, body }) => {
    // O "Gabarito letra X." costuma ficar no fim do comentário; lê direto do corpo inteiro.
    const g = gabaritoDoComentario(body);
    if (g) gab.set(n, g);
    const { enunciado, alts } = splitAlternativas(body, warnings, n);
    if (alts.length) {
      const last = alts[alts.length - 1];
      let cut = cutAtMarker(last.texto);
      if (!cut.comentario && /Gabarito/i.test(last.texto)) {
        // Comentário sem rótulo: assume que a alternativa termina na primeira frase.
        const m = /^(.{12,}?[.!?”"])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ“"])/.exec(last.texto);
        if (m) cut = { texto: m[1].trim(), comentario: last.texto.slice(m[0].length).trim() };
      }
      last.texto = cut.texto;
      return { numero: n, enunciado, alternativas: alts, comentarioInline: cut.comentario };
    }
    const cut = cutAtMarker(enunciado);
    if (!cut.comentario && /Gabarito/i.test(enunciado))
      warnings.push(`Q${n}: não consegui separar o comentário do enunciado nesta questão; confira o texto.`);
    return { numero: n, enunciado: cut.texto, alternativas: alts, comentarioInline: cut.comentario };
  });
  const comments = new Map<number, string | null>();
  for (const r of raws) {
    comments.set(r.numero, r.comentarioInline ? clean(r.comentarioInline) : null);
    if (!gab.has(r.numero)) {
      const g = gabaritoDoComentario(comments.get(r.numero));
      if (g) gab.set(r.numero, g);
    }
  }
  return { raws, comments, gab };
}

function parseVariosTopicos(
  t: string,
  areaPadrao: string,
  warnings: string[]
): QuestaoImportLista[] | null {
  const heads = (re: RegExp) =>
    [...t.matchAll(new RegExp(re.source, 'g'))].map((m) => ({ index: m.index!, end: m.index! + m[0].length }));
  const coms = heads(/QUEST(?:Õ|O)ES COMENTADAS/);
  const listas = heads(/LISTA DE QUEST(?:Õ|O)ES/);
  // Aceita MENOS listas que seções comentadas (PDF recortado): os tópicos sem lista são lidos
  // direto da seção comentada. Mais listas que comentadas = layout desconhecido, usa o fluxo normal.
  if (coms.length < 2 || listas.length === 0 || listas.length > coms.length) return null;

  const saida: QuestaoImportLista[] = [];
  let offset = 0;
  const avisosSecaoSo: string[] = [];

  coms.forEach((c, i) => {
    const titulo = titulosDaSecao(t, c.end) || `Tópico ${i + 1}`;
    const comTexto = t.slice(c.end, i + 1 < coms.length ? coms[i + 1].index : listas[0].index);

    // Tópico sem LISTA correspondente: importa direto da seção comentada.
    if (i >= listas.length) {
      const so = extrairSoDeComentadas(comTexto, avisosSecaoSo);
      const qsSo = montarQuestoes(so.raws, so.comments, so.gab, titulo || areaPadrao, avisosSecaoSo);
      for (const w of avisosSecaoSo) warnings.push(`[${titulo}] ${w}`);
      warnings.push(
        `[${titulo}] Este tópico não tem "LISTA DE QUESTÕES" no PDF; importei ${qsSo.length} questões direto da seção comentada (confira enunciados e alternativas).`
      );
      for (const q of qsSo) saida.push({ ...q, numero: offset + q.numero });
      offset += qsSo.length;
      return;
    }
    let listaTexto = t.slice(listas[i].end, i + 1 < listas.length ? listas[i + 1].index : t.length);

    // O gabarito do tópico vem colado no fim da lista do tópico.
    let gab = new Map<number, Gab>();
    const g = [...listaTexto.matchAll(/GABARITO/g)].map((m) => m.index!);
    if (g.length) {
      const gi = g[g.length - 1];
      gab = parseGabarito(listaTexto.slice(gi));
      listaTexto = listaTexto.slice(0, gi);
    }

    const total = gab.size ? Math.max(...gab.keys()) : 300;
    const avisosSecao: string[] = [];
    const raws: Raw[] = splitByNumber(listaTexto, total, avisosSecao).map(({ n, body }) => {
      const { enunciado, alts } = splitAlternativas(body, avisosSecao, n);
      return { numero: n, enunciado, alternativas: alts };
    });
    const comments = attachComments(raws, comTexto, avisosSecao);

    // Lista cortada/incompleta: a seção comentada tem mais questões que a lista -> completa com elas.
    const so = extrairSoDeComentadas(comTexto, []);
    const numerosLista = new Set(raws.map((r) => r.numero));
    const extras = so.raws.filter((r) => !numerosLista.has(r.numero) && r.numero > (raws.length ? Math.max(...numerosLista) : 0));
    if (extras.length) {
      for (const r of extras) {
        raws.push(r);
        comments.set(r.numero, so.comments.get(r.numero) ?? null);
        const g = so.gab.get(r.numero);
        if (g && !gab.has(r.numero)) gab.set(r.numero, g);
      }
      avisosSecao.push(
        `A lista deste tópico tem só ${numerosLista.size} questões, mas a seção comentada tem mais; acrescentei ${extras.length} direto da seção comentada (confira).`
      );
    }

    // Quem não achou gabarito no bloco usa o "Gabarito letra X" escrito no comentário.
    for (const r of raws) {
      if (!gab.has(r.numero)) {
        const gc = gabaritoDoComentario(comments.get(r.numero));
        if (gc) gab.set(r.numero, gc);
      }
    }

    const qs = montarQuestoes(raws, comments, gab, titulo || areaPadrao, avisosSecao);
    for (const w of avisosSecao) warnings.push(`[${titulo}] ${w}`);
    if (gab.size && qs.length !== gab.size)
      warnings.push(`[${titulo}] Achei ${qs.length} questões, mas o gabarito tem ${gab.size}.`);

    // Numeração única no arquivo inteiro (a de cada tópico recomeça em 1).
    for (const q of qs) saida.push({ ...q, numero: offset + q.numero });
    offset += qs.length;
  });

  return saida.length ? saida : null;
}


/* ------------- Apostilas SEM numeração (ex.: Raciocínio Lógico / Matemática) ------------- */
// Nesse formato os números das questões não existem na camada de texto do PDF. Cada questão começa
// numa linha "(BANCA/ÓRGÃO/ANO) enunciado..." e é numerada aqui pela ORDEM em que aparece.
// O gabarito vem do "Gabarito: Letra X." escrito em cada comentário; a tabela final (sem números)
// só serve de apoio quando concorda com os comentários.

// Aceita "(BANCA/ÓRGÃO/2024)" e variações como "(BANCA/ÓRGÃO/2012/Adaptada)".
const RE_CABECALHO_SEM_NUM = /^\((?:[^()]|\([^()]*\)){0,140}?\/\s*\d{4}[^()]{0,40}\)/;

function ehCabecalhoAt(linhas: string[], i: number): boolean {
  const l = linhas[i];
  if (!l.startsWith('(')) return false;
  return RE_CABECALHO_SEM_NUM.test(l) || RE_CABECALHO_SEM_NUM.test(`${l} ${linhas[i + 1] ?? ''}`);
}

function ehFormatoSemNumeracao(sn: string): boolean {
  if (!/LISTA DE QUEST(?:Õ|O)ES/.test(sn)) return false;
  const linhas = sn.split('\n');
  let semNum = 0;
  let comNum = 0;
  linhas.forEach((l, i) => {
    if (ehCabecalhoAt(linhas, i)) semNum++;
    else if (/^\d{1,3}\s*\.\s*\(/.test(l)) comNum++;
  });
  return semNum >= 3 && comNum * 2 < semNum;
}

function parseSemNumeracao(
  sn: string,
  tituloInicial: string,
  areaPadrao: string,
  warnings: string[]
): ParseResult | null {
  const linhas = sn.split('\n').map((l) => l.trim()).filter(Boolean);
  const secs: { i: number; tipo: 'COM' | 'LISTA' | 'GAB' }[] = [];
  linhas.forEach((l, i) => {
    if (/^QUEST(?:Õ|O)ES COMENTADAS/.test(l)) secs.push({ i, tipo: 'COM' });
    else if (/^LISTA DE QUEST(?:Õ|O)ES/.test(l)) secs.push({ i, tipo: 'LISTA' });
    else if (/^GABARITO\b/.test(l)) secs.push({ i, tipo: 'GAB' });
  });
  const seg = (k: number) => linhas.slice(secs[k].i + 1, k + 1 < secs.length ? secs[k + 1].i : linhas.length);
  const idxDe = (tipo: 'COM' | 'LISTA' | 'GAB') =>
    secs.map((x, k) => (x.tipo === tipo ? k : -1)).filter((k) => k >= 0);
  const coms = idxDe('COM');
  const listas = idxDe('LISTA');
  const gabs = idxDe('GAB');
  if (!listas.length) return null;
  if (coms.length !== listas.length || gabs.length !== listas.length)
    warnings.push(
      `Achei ${coms.length} seção(ões) comentada(s), ${listas.length} lista(s) e ${gabs.length} gabarito(s); pareei pela ordem. Confira.`
    );

  const saida: QuestaoImportLista[] = [];
  let titulo = tituloInicial;
  let offset = 0;

  listas.forEach((kl, t) => {
    let linhasLista = seg(kl);
    // Subtítulo do tópico = 1ª linha depois do cabeçalho, se não for uma questão.
    let sub = '';
    if (linhasLista.length && !ehCabecalhoAt(linhasLista, 0)) {
      sub = linhasLista[0];
      linhasLista = linhasLista.slice(1);
    }
    const nomeTopico = sub || areaPadrao;
    if (t === 0 && titulo === 'Lista importada' && sub) titulo = sub;

    // Separa as questões pelos cabeçalhos "(BANCA/.../ANO)".
    const blocos: string[][] = [];
    // Rótulos de grupo da apostila ("Cebraspe", "Vunesp", "Outras Bancas") ficam numa linha própria
    // logo antes do cabeçalho da próxima questão; não fazem parte da questão anterior.
    const RE_ROTULO_GRUPO = /^[A-ZÀ-Ú][A-Za-zÀ-ú]{2,}(?: [A-ZÀ-Ú][A-Za-zÀ-ú]+){0,2}$/;
    linhasLista.forEach((l, i) => {
      if (ehCabecalhoAt(linhasLista, i)) blocos.push([l]);
      else if (blocos.length) {
        if (RE_ROTULO_GRUPO.test(l) && i + 1 < linhasLista.length && ehCabecalhoAt(linhasLista, i + 1)) return;
        blocos[blocos.length - 1].push(l);
      }
    });
    const avisos: string[] = [];
    const raws: Raw[] = blocos.map((b, n) => {
      const { enunciado, alts } = splitAlternativas(b.join('\n').replace(/\s+/g, ' '), avisos, n + 1);
      return { numero: n + 1, enunciado, alternativas: alts };
    });

    // Comentários (alinhados pelo texto do enunciado) e gabarito de cada um.
    let comTexto = '';
    if (coms[t] !== undefined) {
      let lc = seg(coms[t]);
      if (lc.length && !ehCabecalhoAt(lc, 0)) lc = lc.slice(1);
      comTexto = clean(lc.join(' '));
    }
    const comments = comTexto ? attachComments(raws, comTexto, avisos) : new Map<number, string | null>();
    // O comentário pode terminar com o cabeçalho "(FGV/CVM/2024)" da PRÓXIMA questão (a âncora da
    // FGV começa depois do cabeçalho). Remove esse pedaço do fim.
    const RE_CAB_FINAL = /\s*\((?:[^()]|\([^()]*\)){0,140}?\/\s*\d{4}[^()]{0,40}\)\.?\s*$/;
    for (const [n, c] of comments) if (c && RE_CAB_FINAL.test(c)) comments.set(n, c.replace(RE_CAB_FINAL, '').trim() || null);
    // Todo comentário fecha com "Gabarito: Letra X." / "Gabarito: CERTO." Se sobrou um trecho curto depois
    // dele (título de grupo de banca como "Cebraspe (" ou "Vunesp ("), é início da próxima questão: corta.
    const RE_FIM_GAB = /Gabarito[:.]?\s*(?:oficial\s*)?(?:Letra\s*[A-E]|CERTO|ERRADO|Certo|Errado|ANULADA|Anulada)\.?/gi;
    for (const [n, c] of comments) {
      if (!c) continue;
      const ms = [...c.matchAll(RE_FIM_GAB)];
      if (!ms.length) continue;
      const ult = ms[ms.length - 1];
      const fim = ult.index! + ult[0].length;
      const resto = c.slice(fim).trim();
      if (resto && resto.length <= 40)
        comments.set(n, c.slice(0, fim).trim());
    }
    const gab = new Map<number, Gab>();
    for (const r of raws) {
      const g = gabaritoDoComentario(comments.get(r.numero));
      if (g) gab.set(r.numero, g);
    }

    // Tabela do gabarito (sem números): só entra se concordar com TODOS os gabaritos já lidos.
    if (gab.size < raws.length && gabs[t] !== undefined) {
      const tab = [...seg(gabs[t]).join(' ').matchAll(/LETRA\s*([A-E])(?![A-Za-z])|\b(CERTO|ERRADO|ANULADA|ANULADO)\b/gi)].map(
        (m): Gab =>
          m[1]
            ? { tipo: 'letra', letra: m[1].toUpperCase() }
            : /ANULAD/i.test(m[2])
              ? { tipo: 'anulada' }
              : { tipo: 'ce', correta: /CERTO/i.test(m[2]) }
      );
      const igual = (a: Gab, b: Gab) =>
        a.tipo === b.tipo &&
        (a.tipo !== 'letra' || a.letra === (b as { letra: string }).letra) &&
        (a.tipo !== 'ce' || a.correta === (b as { correta: boolean }).correta);
      if (tab.length === raws.length && raws.every((r) => !gab.has(r.numero) || igual(gab.get(r.numero)!, tab[r.numero - 1]))) {
        for (const r of raws) if (!gab.has(r.numero)) gab.set(r.numero, tab[r.numero - 1]);
      } else if (tab.length) {
        avisos.push(
          'A tabela do gabarito não pôde ser usada (quantidade ou ordem diferente dos comentários); as questões sem "Gabarito:" no comentário ficaram sem resposta.'
        );
      }
    }

    const qs = montarQuestoes(raws, comments, gab, nomeTopico, avisos);
    for (const w of avisos) warnings.push(listas.length > 1 ? `[${nomeTopico}] ${w}` : w);
    if (coms[t] !== undefined && blocos.length === 0) warnings.push(`[${nomeTopico}] Nenhuma questão encontrada na lista.`);
    for (const q of qs) saida.push({ ...q, numero: offset + q.numero });
    offset += qs.length;
  });

  if (!saida.length) return null;
  warnings.push('Questões numeradas pela ordem em que aparecem (o PDF não traz os números no texto).');
  return { titulo, questoes: saida, warnings };
}

/* ------------------------------ Principal ------------------------------ */

export function parseQuestoesPdf(
  input: string[] | string,
  tituloInicial = 'Lista importada',
  areaPadrao = 'Não categorizada'
): ParseResult {
  let titulo = tituloInicial;
  const warnings: string[] = [];
  const sn = stripNoise(Array.isArray(input) ? input.join('\n') : input).normalize('NFC');

  // Apostilas sem numeração de questões (Raciocínio Lógico, Matemática): fluxo próprio.
  if (ehFormatoSemNumeracao(sn)) {
    const r = parseSemNumeracao(sn, tituloInicial, areaPadrao, warnings);
    if (r) return r;
  }

  const t = clean(sn);

  // PDF com vários tópicos, cada um com a sua lista, gabarito e numeração própria.
  const varios = parseVariosTopicos(t, areaPadrao, warnings);
  if (varios) return { titulo, questoes: varios, warnings };

  const gStart = findGabaritoStart(t);
  const gab = gStart >= 0 ? parseGabarito(t.slice(gStart)) : new Map<number, Gab>();
  if (gStart < 0) warnings.push('Gabarito em bloco não encontrado.');
  const total = gab.size ? Math.max(...gab.keys()) : 300;
  const body = gStart >= 0 ? t.slice(0, gStart) : t;

  const RE_LISTA = /LISTA DE QUEST(?:Õ|O)ES/;
  const RE_COM = /QUEST(?:Õ|O)ES COMENTADAS/;
  const lista = lastHeading(body, RE_LISTA, body.length);
  const comH = lastHeading(body, RE_COM, lista ? lista.index : body.length);
const comText = comH ? body.slice(comH.end, lista ? lista.index : body.length) : '';

// Extrai o título do cabeçalho da seção COMENTADAS.
// Ex: "## QUESTÕES COMENTADAS - PREPOSIÇÃO - MULTIBANCAS" → "Preposição"
if (comH && titulo === 'Lista importada') {
  const trecho = body.slice(Math.max(0, comH.index - 20), comH.end + 80);
  const m = trecho.match(
    /QUEST(?:Õ|O)ES\s+COMENTADAS\s*[-–:]\s*([A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-ZÁÉÍÓÚÂÊÔÃÕÇ\s]{2,40})/
  );
  if (m) {
    titulo = m[1]
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
      .join(' ');
  }
}
  const listaText = lista ? body.slice(lista.end) : '';

  let raws: Raw[] = [];
  let comments = new Map<number, string | null>();

  if (lista && comH) {
    raws = splitByNumber(listaText, total, warnings).map(({ n, body }) => {
      const { enunciado, alts } = splitAlternativas(body, warnings, n);
      return { numero: n, enunciado, alternativas: alts };
    });
    comments = attachComments(raws, comText, warnings);
  } else {
    warnings.push(
      'Seção LISTA DE QUESTÕES/QUESTÕES COMENTADAS não encontrada; usando corte por marcadores (menos confiável).'
    );
    const src = comH ? comText : body;
    raws = splitByNumber(src, total, warnings).map(({ n, body }) => {
      const { enunciado, alts } = splitAlternativas(body, warnings, n);
      if (alts.length) {
        const last = alts[alts.length - 1];
        const cut = cutAtMarker(last.texto);
        last.texto = cut.texto;
        return { numero: n, enunciado, alternativas: alts, comentarioInline: cut.comentario };
      }
      const cut = cutAtMarker(enunciado);
      return { numero: n, enunciado: cut.texto, alternativas: alts, comentarioInline: cut.comentario };
    });
    raws.forEach((r) =>
      comments.set(r.numero, r.comentarioInline ? clean(r.comentarioInline) : null)
    );
  }

  // Quem não achou gabarito no bloco usa o "Gabarito letra X" escrito no comentário.
  for (const r of raws) {
    if (!gab.has(r.numero)) {
      const gc = gabaritoDoComentario(comments.get(r.numero));
      if (gc) gab.set(r.numero, gc);
    }
  }

  const questoes = montarQuestoes(raws, comments, gab, areaPadrao, warnings);

  if (gab.size && questoes.length !== gab.size)
    warnings.push(`Achei ${questoes.length} questões, mas o gabarito tem ${gab.size}.`);
  const nums = questoes.map((q) => q.numero);
  if (nums.some((n, i) => n !== i + 1))
    warnings.push('Numeração das questões não é sequencial.');

  return { titulo, questoes, warnings };
}