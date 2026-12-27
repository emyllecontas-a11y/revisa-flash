// src/utils/avisoConteudo.ts
// Texto do aviso mostrado depois de marcar uma atividade como "Feita":
// diz o que mudou na aba Conteúdo (tópico estudado + revisões agendadas).

import type { ResultadoSincConteudo } from '@/services/studyPlanService';

export function mensagemConteudo(resultado: ResultadoSincConteudo): string | null {
  if (resultado.topicos.length > 0) {
    return resultado.topicos
      .map((t) =>
        t.status === 'revisado'
          ? `"${t.nome}" concluído no Conteúdo — revisões de 1, 7, 15, 30 e 60 dias agendadas.`
          : `"${t.nome}" agora está Estudando — revisão de 1 dia agendada.`,
      )
      .join(' ');
  }
  switch (resultado.motivo) {
    case 'varios_topicos':
      return 'Esta semana tem mais de um tópico nesta disciplina, então não sei qual você estudou. Marque o tópico na aba Conteúdo.';
    case 'sem_topico':
      return 'Esta atividade não está ligada a um tópico do Conteúdo, então só as horas foram registradas.';
    case 'revisoes_desfeitas':
      return 'As revisões criadas por esta atividade foram desfeitas.';
    case 'revisoes_mantidas':
      return 'As revisões foram mantidas, porque já houve mudanças depois.';
    case 'erro':
      return 'A atividade foi marcada, mas não consegui atualizar o Conteúdo.';
    default:
      return null;
  }
}
