// src/lib/cronogramaApelidos.ts
// Regras da aba "Temas" da importação de cronograma:
//  1. GRUPOS (Odontologia, SUS/EBSERH...) não são disciplinas: dão erro e nunca viram disciplina.
//  2. APELIDOS: o nome curto que você usa na planilha → o nome da disciplina cadastrada no app.
//  3. ATIVIDADES (revisão, simulado, questões...) não são assunto: entram só como texto do tema da semana.
//
// Este arquivo é só texto e regras (não mexe em banco nem em planilha),
// por isso pode ser testado sozinho.

/** Minúsculas, sem acento, espaços colapsados. "  Revisão  GERAL " vira "revisao geral". */
export function normalizarChave(v: unknown): string {
  return String(v ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

// ---------------------------------------------------------------------------
// 1. GRUPOS — nunca são disciplina
// ---------------------------------------------------------------------------

/** Nomes de grupo. Na coluna Disciplina da aba Temas viram erro. */
export const GRUPOS_NAO_DISCIPLINA: readonly string[] = ['Odontologia', 'SUS/EBSERH', 'SUS e EBSERH'];

const CHAVES_GRUPO = new Set(GRUPOS_NAO_DISCIPLINA.map(normalizarChave));

export function ehGrupo(nome: unknown): boolean {
  return CHAVES_GRUPO.has(normalizarChave(nome));
}

/** Mensagem de erro clara, em português simples, para a caixa vermelha do preview. */
export function mensagemErroGrupo(nome: string, periodo?: string): string {
  const onde = periodo ? `Aba Temas (período ${periodo})` : 'Aba Temas';
  return (
    `${onde}: "${nome}" é um grupo, não uma disciplina. ` +
    `Troque pela disciplina específica (Periodontia, Patologia, Cirurgia, Farmacologia…; ` +
    `para o SUS e a EBSERH use "SUS" ou "EBSERH").`
  );
}

// ---------------------------------------------------------------------------
// 2. APELIDOS — nome da planilha → nome real da disciplina cadastrada
// ---------------------------------------------------------------------------
// PARA CORRIGIR: mude só o texto da direita (o nome real, igual ao que aparece no app).
// Maiúscula, acento e espaço extra não importam.
// Nomes iguais ao cadastrado (Cirurgia, Periodontia, SUS...) não precisam estar aqui.

export const APELIDOS_DISCIPLINA: Readonly<Record<string, string>> = {
  'Patologia': 'Patologia oral',
  'Emergências Médicas': 'Emergências',
  'Trauma Dentoalveolar': 'Traumatologia bucomaxilofacial',
  'EBSERH': 'Legislação da EBSERH',
  // Com dúvida — desligados até você confirmar (tire as barras // para ligar):
  // 'Anatomia/Oclusão': 'Anatomia',
  // 'Pac. Sist. Comprometidos': 'Odontologia hospitalar',
};

// Estes nomes aparecem na sua planilha mas NÃO existem como disciplina cadastrada.
// Ficam sem apelido de propósito: ou você aponta cada um para uma disciplina acima,
// ou eles aparecem em "Conteúdos novos" (desmarcados) para você decidir.
//   ATM, Biossegurança, Cariologia, Código de Ética, Dentística, Endodontia,
//   Materiais Dentários, Odontopediatria, Prótese, Radiologia, Saúde Coletiva

const MAPA_APELIDOS = new Map<string, string>(
  Object.entries(APELIDOS_DISCIPLINA).map(([apelido, real]) => [normalizarChave(apelido), real]),
);

/** Devolve o nome real da disciplina. Se não houver apelido, devolve o nome como veio (sem espaços nas pontas). */
export function resolverApelido(nome: string): string {
  const limpo = String(nome ?? '').trim();
  return MAPA_APELIDOS.get(normalizarChave(limpo)) ?? limpo;
}

// ---------------------------------------------------------------------------
// 3. ATIVIDADES — revisão, simulado, questões... não são assunto
// ---------------------------------------------------------------------------

/**
 * Texto que COMEÇA com uma destas palavras (ou é exatamente "alternado") é atividade do cronograma,
 * não assunto. Exemplos: "Revisão geral da semana", "Simulado final SUS/EBSERH", "Questões e revisão".
 */
const COMECO_DE_ATIVIDADE = /^(revisao|simulado|questao|questoes|reforco|fechamento|flashcard|flashcards|pausa|almoco)\b/;

export function ehAtividade(texto: unknown): boolean {
  const chave = normalizarChave(texto);
  if (chave === '') return false;
  return chave === 'alternado' || COMECO_DE_ATIVIDADE.test(chave);
}
