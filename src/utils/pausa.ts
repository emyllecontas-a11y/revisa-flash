// Lembretes de horário: não se marcam como feitos nem contam como atividade.
// Pausa/almoço e os blocos gerais "Revisão"/"Questões". Com disciplina no nome, continua tendo check.
export const ehPausa = (tipo?: string | null, nome?: string | null): boolean =>
  tipo === 'break' || (tipo === 'other' && /^(pausa|almo[cç]o|intervalo)\b/i.test((nome ?? '').trim()));

export const ehLembrete = (tipo?: string | null, nome?: string | null): boolean =>
  ehPausa(tipo, nome) ||
  // Simulado também é só lembrança
  tipo === 'exam' || /\bsimulados?\b/i.test(nome ?? '') ||
  // "Revisão - Flashcard(s)" é só lembrança, seja qual for o tipo cadastrado
  /^revis[aã]o\s*[-–—:]\s*flash ?cards?$/i.test((nome ?? '').trim()) ||
  ((tipo === 'review' || tipo === 'questions') && /^(revis[aã]o|revis[oõ]es|quest[aã]o|quest[oõ]es)$/i.test((nome ?? '').trim()));
