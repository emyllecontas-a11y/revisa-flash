// Lê e grava só study_note_analises e study_note_links. Toda consulta filtra user_id.
// Este arquivo nunca toca nas anotações.
import { persistirAnalise, persistirLigacao } from '@/lib/notas/zettelkasten_persist';
import { agendarSync } from '@/services/notas/notasSync';
import { CONCEITO_RECUSADO, NAO_REPETIDA, idLink, type AnaliseSalva, type LinkSalvo } from '@/lib/zettel/analise';

async function banco(): Promise<any> {
  const { getDb } = await import('@/lib/db');
  return getDb();
}

export async function observarZettel(
  userId: string,
  aoMudar: (dados: { analises: AnaliseSalva[]; links: LinkSalvo[] }) => void,
) {
  const db = await banco();
  let analises: AnaliseSalva[] | null = null;
  let links: LinkSalvo[] | null = null;
  const emitir = () => {
    if (analises && links) aoMudar({ analises, links });
  };
  const vivos = (docs: any[]) => docs.map((d) => d.toMutableJSON()).filter((d) => !d.is_deleted);
  const subs = [
    db.study_note_analises.find({ selector: { user_id: userId } }).$.subscribe((docs: any[]) => {
      analises = vivos(docs);
      emitir();
    }),
    db.study_note_links.find({ selector: { user_id: userId } }).$.subscribe((docs: any[]) => {
      links = vivos(docs);
      emitir();
    }),
  ];
  return () => subs.forEach((s) => s.unsubscribe());
}

export async function gravarAnalise(analise: AnaliseSalva, sugestoes: LinkSalvo[]) {
  const db = await banco();
  for (const s of sugestoes) await persistirLigacao(db, s);
  // A análise vai por último: sem ela, o mesmo texto pode ser reenviado
  await persistirAnalise(db, analise);
  agendarSync(analise.user_id);
}

type Decisao =
  | { link: LinkSalvo; estado: 'aceita' | 'recusada'; hashA: string; hashB: string }
  | { notaId: string; conceito: string }
  | { naoRepetida: [string, string] };

/** Só é chamada por clique da usuária. Devolve o id gravado, para desfazer. */
export async function gravarDecisao(userId: string, decisao: Decisao): Promise<string> {
  const db = await banco();
  const agora = new Date().toISOString();
  const base = { user_id: userId, registro: 'decisao' as const, created_at: agora, updated_at: agora, is_deleted: false };
  let linha: LinkSalvo;
  if ('link' in decisao) {
    const { nota_a, nota_b, tipo } = decisao.link;
    linha = {
      ...base,
      id: await idLink(userId, nota_a, nota_b, 'decisao', tipo),
      nota_a, nota_b, tipo, conceito: '', estado: decisao.estado,
      justificativa: decisao.estado === 'aceita' ? (decisao.link.justificativa ?? null) : null,
      hash_a: decisao.hashA, hash_b: decisao.hashB,
    };
  } else if ('naoRepetida' in decisao) {
    const [nota_a, nota_b] = [...decisao.naoRepetida].sort();
    linha = {
      ...base,
      // o 6º valor separa este id do id de "aceitar/recusar" do mesmo par
      id: await idLink(userId, nota_a!, nota_b!, 'decisao', NAO_REPETIDA, NAO_REPETIDA),
      nota_a: nota_a!, nota_b: nota_b!, tipo: NAO_REPETIDA, conceito: '', estado: 'recusada',
    };
  } else {
    linha = {
      ...base,
      id: await idLink(userId, decisao.notaId, '', 'decisao', CONCEITO_RECUSADO, decisao.conceito),
      nota_a: decisao.notaId, nota_b: '', tipo: CONCEITO_RECUSADO, conceito: decisao.conceito, estado: 'recusada',
    };
  }
  await persistirLigacao(db, linha);
  agendarSync(userId);
  return linha.id;
}

async function marcarExcluida(docs: any[]) {
  const agora = new Date().toISOString();
  for (const doc of docs) await doc.incrementalPatch({ is_deleted: true, updated_at: agora, server_updated_at: null });
}

export async function desfazerDecisao(userId: string, id: string) {
  const db = await banco();
  const doc = await db.study_note_links.findOne(id).exec();
  if (!doc || doc.user_id !== userId) return;
  await marcarExcluida([doc]);
  agendarSync(userId);
}

/** Apaga o que a IA gerou. As decisões da usuária ficam. */
export async function apagarSugestoes(userId: string) {
  const db = await banco();
  await marcarExcluida(await db.study_note_analises.find({ selector: { user_id: userId } }).exec());
  const links = await db.study_note_links.find({ selector: { user_id: userId } }).exec();
  await marcarExcluida(links.filter((l: any) => l.registro === 'sugestao'));
  agendarSync(userId);
}
