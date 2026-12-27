// Liga o texto de uma anotação a disciplinas, tópicos e subtópicos. Funções puras.
// O texto salvo nunca é alterado; só compara cópias normalizadas.
import type { Vinculo } from '@/services/notas/tipos';
import { chaveDisciplina } from '@/lib/cronogramaApelidos';

export interface Assunto {
  tipo: Vinculo['tipo'];
  id: string;
  nome: string;
  disciplinaId: string;
  /** Tópico pai, só em subtópico. */
  topicoId?: string;
  apelidos: string[];
}

export interface ContextoResolvido {
  alvo: { tipo: Vinculo['tipo']; id: string } | null;
  disciplinaId: string | null;
  apenasSugestao?: boolean;
}

/** O que a tela, a sessão ou a agenda sabem sobre o estudo atual (ids ou nomes). */
export interface PistasDeContexto {
  disciplinaNome?: string | null;
  topicoId?: string | null;
  topicoNome?: string | null;
  subtopicoNome?: string | null;
}

export const chaveVinculo = (v: { tipo: string; alvo_id: string }) => `${v.tipo}:${v.alvo_id}`;

const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const EXCECOES = new Set(['mais', 'pois', 'depois', 'dois', 'seis', 'pais', 'lapis', 'virus', 'onibus', 'atlas']);
const PLURAIS: [string, string][] = [
  ['coes', 'cao'], ['oes', 'ao'], ['ais', 'al'], ['eis', 'el'], ['ois', 'ol'], ['res', 'r'], ['zes', 'z'], ['ns', 'm'],
];

export function singular(palavra: string): string {
  const p = semAcento(palavra).toLowerCase();
  if (EXCECOES.has(p) || p.length <= 3) return p;
  for (const [fim, troca] of PLURAIS) if (p.endsWith(fim)) return p.slice(0, -fim.length) + troca;
  return p.endsWith('s') ? p.slice(0, -1) : p;
}

const GENERICAS = new Set(
  ['introdução', 'conceitos', 'revisão', 'geral', 'questões', 'aula', 'anatomia', 'classificação'].map(singular),
);

const palavras = (texto: string) => texto.normalize('NFC').match(/[\p{L}\p{N}]+/gu) ?? [];

interface Termo { assunto: Assunto; chaves: string[]; sigla: string | null; generico: boolean }

const cache = new WeakMap<Assunto[], Termo[]>();

function compilar(dicionario: Assunto[]): Termo[] {
  let termos = cache.get(dicionario);
  if (termos) return termos;
  termos = [];
  for (const assunto of dicionario) {
    for (const nome of [assunto.nome, ...assunto.apelidos]) {
      const originais = palavras(nome);
      if (originais.length === 0) continue;
      const chaves = originais.map(singular);
      const cru = semAcento(originais[0]!);
      const ehSigla = originais.length === 1 && /^(?=.*[A-Z])[A-Z0-9]{2,4}$/.test(cru);
      const generico = originais.length === 1 && GENERICAS.has(chaves[0]);
      // Uma palavra curta que não é sigla nem genérica nunca vincula sozinha
      if (originais.length === 1 && !ehSigla && !generico && cru.length < 5) continue;
      termos.push({ assunto, chaves, sigla: ehSigla ? cru : null, generico });
    }
  }
  cache.set(dicionario, termos);
  return termos;
}

const doTexto = (assunto: Assunto, sugestao: boolean): Vinculo => ({
  tipo: assunto.tipo, alvo_id: assunto.id, origem: 'texto', sugestao,
});

/** Vínculos tirados só do texto. `disciplinaDoContexto` desempata nomes repetidos. */
function lerTexto(texto: string, dicionario: Assunto[], disciplinaDoContexto: string | null): Vinculo[] {
  const originais = palavras(texto).map(semAcento);
  const chaves = originais.map(singular);
  const achados: { inicio: number; tam: number; termo: Termo }[] = [];
  for (const termo of compilar(dicionario)) {
    const tam = termo.chaves.length;
    for (let i = 0; i + tam <= chaves.length; i++) {
      if (termo.sigla ? originais[i] !== termo.sigla : !termo.chaves.every((c, j) => chaves[i + j] === c)) continue;
      achados.push({ inicio: i, tam, termo });
    }
  }
  // A sequência mais longa vence; no mesmo trecho, todos os alvos formam um grupo
  achados.sort((a, b) => b.tam - a.tam || a.inicio - b.inicio);
  const trechos: { inicio: number; tam: number; termos: Termo[] }[] = [];
  for (const a of achados) {
    const igual = trechos.find((t) => t.inicio === a.inicio && t.tam === a.tam);
    if (igual) igual.termos.push(a.termo);
    else if (!trechos.some((t) => a.inicio < t.inicio + t.tam && t.inicio < a.inicio + a.tam)) {
      trechos.push({ inicio: a.inicio, tam: a.tam, termos: [a.termo] });
    }
  }
  const citadas = new Set(
    trechos.flatMap((t) => (t.termos.length === 1 && t.termos[0].assunto.tipo === 'disciplina' ? [t.termos[0].assunto.id] : [])),
  );

  const porAlvo = new Map<string, Vinculo>();
  const juntar = (v: Vinculo) => {
    const atual = porAlvo.get(chaveVinculo(v));
    if (!atual || (atual.sugestao && !v.sugestao)) porAlvo.set(chaveVinculo(v), v);
  };
  for (const trecho of trechos) {
    const unicos = [...new Map(trecho.termos.map((t) => [`${t.assunto.tipo}:${t.assunto.id}`, t])).values()];
    const comuns = unicos.filter((t) => !t.generico);
    for (const t of unicos) {
      if (t.generico && disciplinaDoContexto === t.assunto.disciplinaId) juntar(doTexto(t.assunto, true));
    }
    if (comuns.length === 1) juntar(doTexto(comuns[0].assunto, false));
    if (comuns.length < 2) continue;
    let resolvido: Termo | null = null;
    for (const disciplinas of [new Set(disciplinaDoContexto ? [disciplinaDoContexto] : []), citadas]) {
      const da = comuns.filter((t) => disciplinas.has(t.assunto.disciplinaId) && t.assunto.tipo !== 'disciplina');
      if (da.length === 1) { resolvido = da[0]; break; }
    }
    if (resolvido) juntar(doTexto(resolvido.assunto, false));
    else comuns.slice(0, 3).forEach((t) => juntar(doTexto(t.assunto, true)));
  }
  return [...porAlvo.values()];
}

/** O texto cita, com certeza, um tópico ou subtópico de outra disciplina? */
function citaOutraDisciplina(vinculos: Vinculo[], dicionario: Assunto[], disciplinaId: string | null) {
  if (!disciplinaId) return false;
  return vinculos.some((v) => {
    if (v.sugestao || v.tipo === 'disciplina') return false;
    const a = dicionario.find((x) => x.tipo === v.tipo && x.id === v.alvo_id);
    return !!a && a.disciplinaId !== disciplinaId;
  });
}

export function reconhecer(
  texto: string,
  dicionario: Assunto[],
  contexto: ContextoResolvido | null,
  rejeitados: string[] = [],
): Vinculo[] {
  const lidos = lerTexto(texto, dicionario, contexto?.disciplinaId ?? null);
  const iniciais: Vinculo[] = contexto?.alvo
    ? [{ tipo: contexto.alvo.tipo, alvo_id: contexto.alvo.id, origem: 'contexto', sugestao: !!contexto.apenasSugestao }]
    : [];
  return atualizarVinculos(iniciais, texto, dicionario, rejeitados, lidos);
}

/** Recalcula só o que veio do texto. Manual e contexto ficam; rejeitados não voltam. */
export function atualizarVinculos(
  atuais: Vinculo[],
  texto: string,
  dicionario: Assunto[],
  rejeitados: string[] = [],
  jaLidos?: Vinculo[],
): Vinculo[] {
  const achar = (v: Vinculo) => dicionario.find((a) => a.tipo === v.tipo && a.id === v.alvo_id);
  const doContexto = atuais.find((v) => v.origem === 'contexto');
  const disciplina = (doContexto && achar(doContexto)?.disciplinaId) || null;
  const lidos = jaLidos ?? lerTexto(texto, dicionario, disciplina);
  const rebaixar = citaOutraDisciplina(lidos, dicionario, disciplina);

  const saida = new Map<string, Vinculo>();
  for (const v of atuais) {
    // Alvo fora do catálogo (ainda não sincronizado ou excluído): guardar, a tela esconde
    if (v.origem === 'texto' && achar(v)) continue;
    saida.set(chaveVinculo(v), v.origem === 'contexto' && rebaixar ? { ...v, sugestao: true } : v);
  }
  for (const v of lidos) {
    const antes = saida.get(chaveVinculo(v));
    if (!antes || (antes.origem === 'contexto' && antes.sugestao && !v.sugestao)) saida.set(chaveVinculo(v), v);
  }
  return [...saida.values()].filter((v) => !rejeitados.includes(chaveVinculo(v)));
}

/** Acha no catálogo o que as pistas dizem. Só nome igual, nunca "contém". */
export function resolverContexto(pistas: PistasDeContexto, dicionario: Assunto[]): ContextoResolvido | null {
  const nome = (t: string | null | undefined) => palavras(t ?? '').map((p) => semAcento(p).toLowerCase()).join(' ');
  const disciplina = pistas.disciplinaNome
    ? dicionario.find((a) => a.tipo === 'disciplina' && chaveDisciplina(a.nome) === chaveDisciplina(pistas.disciplinaNome))
    : undefined;
  const unico = (tipo: Assunto['tipo'], texto: string | null | undefined) => {
    if (!nome(texto) || (pistas.disciplinaNome && !disciplina)) return undefined;
    const iguais = dicionario.filter(
      (a) => a.tipo === tipo && nome(a.nome) === nome(texto) && (!disciplina || a.disciplinaId === disciplina.id),
    );
    return iguais.length === 1 ? iguais[0] : undefined;
  };
  let porId = dicionario.find((a) => a.tipo === 'topico' && a.id === pistas.topicoId);
  if (porId && disciplina && porId.disciplinaId !== disciplina.id) porId = undefined;
  const alvo =
    porId ??
    unico('subtopico', pistas.subtopicoNome) ??
    unico('topico', pistas.subtopicoNome) ??
    unico('topico', pistas.topicoNome) ??
    unico('subtopico', pistas.topicoNome) ??
    disciplina;
  return alvo ? { alvo: { tipo: alvo.tipo, id: alvo.id }, disciplinaId: alvo.disciplinaId } : null;
}
