// "Analisar esta anotação": pede conceitos, escolhe candidatas no aparelho e pede relações.
// Só grava se tudo der certo. A anotação nunca é alterada.
import { acharNoCatalogo, gerarChaveConceito } from '@/lib/zettel/conceitos';
import { escolherCandidatas, palavrasFortes, type FichaIndexavel } from '@/lib/zettel/candidatas';
import { idAnalise, idLink, sha256, type AnaliseSalva, type LinkSalvo } from '@/lib/zettel/analise';
import type { ConceitoNota, TipoRelacao } from '@/lib/zettel/tipos';
import type { Assunto } from '@/lib/notas/reconhecerAssuntos';
import type { StudyNote } from '@/services/notas/tipos';
import { pedirConceitos, pedirRelacoes, type ErroConectar } from '@/services/ia/sugestao';
import { gravarAnalise } from './repositorio';

export type ResultadoAnalise =
  | { tipo: 'ok'; conceitos: number; relacoes: number }
  | { tipo: 'ja_analisada' }
  | { tipo: 'curta' }
  | { tipo: 'erro'; codigo: ErroConectar };

export interface EntradaAnalise {
  userId: string;
  nota: StudyNote;
  notas: StudyNote[];
  analises: AnaliseSalva[];
  dicionario: Assunto[];
  aceitos: () => string[];
}

const reais = { pedirConceitos, pedirRelacoes, gravarAnalise };
export type DependenciasAnalise = typeof reais;

export const ehFicha = (n: StudyNote) => !n.is_deleted && !n.conflito_de && !!n.texto.trim();

const RELACOES: string[] = [
  'mesmo_conceito', 'complementa', 'exemplo_de', 'parte_de', 'causa_de',
  'contraste', 'possivel_contradicao', 'possivel_duplicata',
];

const chavesDe = (conceitos: ConceitoNota[]) =>
  conceitos.flatMap((c) => [c.chave, ...[...c.sinonimos, ...c.amplos].map(gerarChaveConceito)]).filter(Boolean);

const assuntosDe = (n: StudyNote) =>
  n.vinculos.filter((v) => !v.sugestao && v.tipo !== 'disciplina').map((v) => v.alvo_id);

/** Nomes já usados que têm palavra em comum com o texto. Não manda o catálogo inteiro. */
function nomesProvaveis(texto: string, analises: AnaliseSalva[], dicionario: Assunto[]): string[] {
  const doTexto = palavrasFortes(texto);
  const todos = [
    ...dicionario.map((a) => a.nome),
    ...analises.flatMap((a) => (a.conceitos ?? []).map((c) => c.nomeOriginal)),
  ];
  const provaveis = todos.filter((n) => n.length <= 80 && [...palavrasFortes(n)].some((p) => doTexto.has(p)));
  return [...new Set(provaveis)].slice(0, 100);
}

export async function analisarFicha(
  entrada: EntradaAnalise,
  deps: DependenciasAnalise = reais,
): Promise<ResultadoAnalise> {
  const { userId, nota, notas, analises, dicionario, aceitos } = entrada;
  if (!aceitos().length) return { tipo: 'erro', codigo: 'consentimento' };
  if (nota.user_id !== userId || !ehFicha(nota) || nota.texto.trim().split(/\s+/).length < 3) return { tipo: 'curta' };

  const hash = await sha256(nota.texto);
  const minhas = analises.filter((a) => a.user_id === userId && !a.is_deleted);
  if (minhas.some((a) => a.nota_id === nota.id && a.hash_texto === hash)) return { tipo: 'ja_analisada' };

  const texto = nota.texto.slice(0, 1500);
  const rc = await deps.pedirConceitos(texto, nomesProvaveis(texto, minhas, dicionario), aceitos());
  if (rc.tipo === 'erro') return rc;

  const porChave = new Map<string, ConceitoNota>();
  for (const c of rc.dados) {
    const doCatalogo = acharNoCatalogo(c.nome, dicionario);
    const nomeOriginal = doCatalogo?.nome ?? c.nome;
    const chave = gerarChaveConceito(nomeOriginal);
    if (chave) porChave.set(chave, { chave, nomeOriginal, sinonimos: c.sinonimos, amplos: c.amplos });
  }
  const conceitos = [...porChave.values()];

  const outras = notas.filter((n) => n.user_id === userId && n.id !== nota.id && ehFicha(n));
  const indexaveis: FichaIndexavel[] = [];
  const hashes = new Map<string, string>();
  for (const n of outras) {
    hashes.set(n.id, await sha256(n.texto));
    const analise = minhas.find((a) => a.nota_id === n.id && a.hash_texto === hashes.get(n.id));
    indexaveis.push({ id: n.id, texto: n.texto, chaves: chavesDe(analise?.conceitos ?? []), assuntos: assuntosDe(n) });
  }
  const escolhidas = escolherCandidatas(
    { id: nota.id, texto: nota.texto, chaves: chavesDe(conceitos), assuntos: assuntosDe(nota) },
    indexaveis,
  ).map((id) => outras.find((n) => n.id === id)!);

  const agora = new Date().toISOString();
  const sugestoes: LinkSalvo[] = [];
  if (escolhidas.length) {
    if (!aceitos().length) return { tipo: 'erro', codigo: 'consentimento' };
    const rr = await deps.pedirRelacoes(
      texto,
      escolhidas.map((n, i) => ({ n: i + 1, texto: n.texto.slice(0, 600) })),
      aceitos(),
    );
    if (rr.tipo === 'erro') return rr;
    for (const r of rr.dados) {
      const outra = escolhidas[r.n - 1];
      if (!outra || !RELACOES.includes(r.tipo)) return { tipo: 'erro', codigo: 'erro' };
      const [a, b] = r.sentido === 'candidata_para_nova' ? [outra.id, nota.id] : [nota.id, outra.id];
      const hashDe = (id: string) => (id === nota.id ? hash : hashes.get(id)!);
      sugestoes.push({
        id: await idLink(userId, a, b, 'sugestao', r.tipo as TipoRelacao),
        user_id: userId, nota_a: a, nota_b: b, conceito: '', tipo: r.tipo,
        registro: 'sugestao', estado: 'sugerida', confianca: r.confianca,
        justificativa: (r.justificativa ?? '').slice(0, 200), hash_a: hashDe(a), hash_b: hashDe(b),
        created_at: agora, updated_at: agora, is_deleted: false,
      });
    }
  }

  // "Desligar" no meio do caminho: nada é gravado
  if (!aceitos().length) return { tipo: 'erro', codigo: 'consentimento' };
  try {
    await deps.gravarAnalise(
      {
        id: await idAnalise(userId, nota.id), user_id: userId, nota_id: nota.id, hash_texto: hash,
        conceitos, versao: 1, created_at: agora, updated_at: agora, is_deleted: false,
      },
      sugestoes,
    );
  } catch {
    return { tipo: 'erro', codigo: 'erro' };
  }
  return { tipo: 'ok', conceitos: conceitos.length, relacoes: sugestoes.length };
}
