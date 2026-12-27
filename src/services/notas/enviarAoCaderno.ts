// Envia uma anotação ao Caderno de Erros uma única vez.
import type { ErrorType } from '@/contexts/ErrorContext';
import type { StudyNote } from './tipos';

export const TIPOS_DE_ERRO: Record<'conceito' | 'interpretacao' | 'memoria' | 'atencao', ErrorType> = {
  conceito: 'Conceito', interpretacao: 'Interpretação', memoria: 'Memória', atencao: 'Atenção',
};

const emEnvio = new Set<string>();

export async function enviarAoCaderno(
  notaId: string,
  dados: { pergunta: string; respostaCorreta: string; tipo: keyof typeof TIPOS_DE_ERRO; disciplinaId?: string; topico?: string },
  portas: {
    ler: (id: string) => Promise<StudyNote | null>;
    criarErro: (erro: {
      question: string; correctAnswer: string; type: ErrorType; discipline_id?: string; topic?: string; source?: string;
    }) => Promise<{ id: string }>;
    marcar: (id: string, erroId: string) => Promise<void>;
  },
): Promise<void> {
  if (emEnvio.has(notaId)) return;
  emEnvio.add(notaId);
  try {
    const nota = await portas.ler(notaId);
    if (!nota || nota.erro_id) return;
    const erro = await portas.criarErro({
      question: dados.pergunta.trim(),
      correctAnswer: dados.respostaCorreta.trim(),
      type: TIPOS_DE_ERRO[dados.tipo],
      discipline_id: dados.disciplinaId,
      topic: dados.topico,
      source: 'Meu Segundo Cérebro',
    });
    await portas.marcar(notaId, erro.id);
  } finally {
    emEnvio.delete(notaId);
  }
}
