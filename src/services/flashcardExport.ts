import { localDateStr } from "@/utils/date";

export async function montarExportacao(userId: string, db: any) {
  if (!userId || !db) {
    throw new Error('Usuário ou banco não informado.');
  }

  const cardsQuery = await db.flashcards.find().exec();
  const rawCards = cardsQuery.map((c: any) => c.toJSON()).filter((c: any) => c.user_id === userId && c.isDeleted !== true);

  const decksDeCartoes = new Set<string>();
  for (const c of rawCards) {
    if (c.deck_id) decksDeCartoes.add(c.deck_id);
  }

  const decksQuery = await db.decks.find().exec();
  const rawDecks = decksQuery.map((d: any) => d.toJSON()).filter((d: any) => decksDeCartoes.has(d.id));

  const deckMap = new Map<string, string>();
  for (const d of rawDecks) {
    deckMap.set(d.id, d.name || 'Sem Baralho');
  }

  const cartoes = rawCards.map((c: any) => ({
    id: c.id,
    baralho: deckMap.get(c.deck_id) || c.deckName || 'Sem Baralho',
    topico: c.topico || '',
    front: c.front || '',
    back: c.back || '',
    front_image_url: c.front_image_url || null,
    back_image_url: c.back_image_url || null,
    createdAt: c.createdAt || new Date().toISOString(),
    dueDate: c.dueDate || null,
    reps: c.reps || 0,
    lapses: c.lapses || 0,
    stability: c.stability || 0,
    difficulty: c.difficulty || 0,
    state: c.state || 0,
    lastReview: c.lastReview || null
  }));

  const baralhos = rawDecks.map((d: any) => ({
    id: d.id,
    name: d.name || 'Sem Baralho'
  }));

  return {
    exportadoEm: localDateStr(),
    baralhos,
    cartoes
  };
}

export function paraJson(dados: any): string {
  const payload = {
    versao: 1,
    exportadoEm: dados.exportadoEm,
    baralhos: dados.baralhos,
    cartoes: dados.cartoes
  };
  return JSON.stringify(payload, null, 2);
}

export function paraCsv(dados: any): string {
  const headers = [
    'id',
    'baralho',
    'topico',
    'front',
    'back',
    'front_image_url',
    'back_image_url',
    'createdAt',
    'dueDate',
    'reps',
    'lapses',
    'stability',
    'difficulty',
    'state',
    'lastReview'
  ];

  const escapeCell = (val: any) => {
    if (val === null || val === undefined) return '';
    let str = String(val);
    // Evita injeção de fórmulas no Excel (células começando com =, +, -, @)
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'` + str;
    }
    // Se contém ;, ", ou quebra de linha, envolve em aspas e duplica aspas internas
    if (str.includes(';') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      str = '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  };

  const rows = [headers.join(';')];
  for (const c of dados.cartoes || []) {
    const row = [
      escapeCell(c.id),
      escapeCell(c.baralho),
      escapeCell(c.topico),
      escapeCell(c.front),
      escapeCell(c.back),
      escapeCell(c.front_image_url),
      escapeCell(c.back_image_url),
      escapeCell(c.createdAt),
      escapeCell(c.dueDate),
      escapeCell(c.reps),
      escapeCell(c.lapses),
      escapeCell(c.stability),
      escapeCell(c.difficulty),
      escapeCell(c.state),
      escapeCell(c.lastReview)
    ];
    rows.push(row.join(';'));
  }

  // BOM UTF-8 (\uFEFF) para correto reconhecimento de acentos no Excel
  return '\uFEFF' + rows.join('\r\n');
}
