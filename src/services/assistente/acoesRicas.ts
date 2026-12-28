// Gravações do assistente estendido. Cada função só é chamada por clique.
import { alterarNota, lerNota } from '@/services/notas/notasRepositorio';

/** Acrescenta ao final; o texto anterior fica intacto. Devolve como desfazer. */
export async function anexarTexto(userId: string, notaId: string, acrescimo: string) {
  const nota = await lerNota(userId, notaId);
  const novo = acrescimo.trim();
  if (!nota || !novo) throw new Error('Nada para anexar');
  const antes = nota.texto;
  const depois = antes ? `${antes}\n${novo}` : novo;
  await alterarNota(userId, notaId, (n) => ({ texto: n.texto ? `${n.texto}\n${novo}` : novo }));
  // Só desfaz se ninguém mexeu no texto depois
  return () => alterarNota(userId, notaId, (n) => (n.texto === depois ? { texto: antes } : {}));
}

export async function marcarDuvida(userId: string, notaId: string) {
  await alterarNota(userId, notaId, (n) =>
    n.marcadores.includes('duvida') && !n.duvida_resolvida_em
      ? {}
      : { marcadores: [...new Set([...n.marcadores, 'duvida'])], duvida_resolvida_em: null },
  );
}

export async function criarTarefaDePesquisa(assunto: string) {
  const { createStudyTask } = await import('@/services/studyPlanService');
  await createStudyTask({
    name: `Pesquisar: ${assunto.trim()}`.slice(0, 120),
    activity_type: 'theory',
    color: '#FE7802',
    theme_rule: 'none',
    default_duration_min: 30,
  });
}
