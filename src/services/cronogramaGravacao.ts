// src/services/cronogramaGravacao.ts
// Grava no banco local o cronograma já validado: tarefas, linha do tempo de temas e blocos da rotina.
// Saiu de dentro do CronogramaImportModal para poder ser testado (inclusive "importar duas vezes").
// Não cria disciplinas nem tópicos — isso é feito antes, só a partir da aba Temas.

import { tarefaDoBlocoRotina, temaEhSoTexto, textoDoTema, type ValidationResult } from "./cronogramaImporter";
import {
  upsertStudyTaskByName,
  upsertStudyWeeklyBlock,
  upsertStudyThemeTimeline,
  findActiveWeeklyBlock,
  findStudyTaskByName,
  updateStudyTask,
} from "./studyPlanService";

export interface ContagemGravacao {
  tarefas: { criadas: number; atualizadas: number; puladas: number };
  periodos: { criados: number; atualizados: number; pulados: number };
  blocos: { criados: number; atualizados: number; pulados: number };
}

export interface OpcoesGravacao {
  userId: string;
  /** Data de hoje no formato AAAA-MM-DD (usada como início dos blocos novos). */
  hoje: string;
  /** Acha o id do tópico na aba Conteúdos pela disciplina + tópico (ou undefined). */
  buscarTopicoId: (disciplina: string, topico: string) => string | undefined;
  /** Compara nomes ignorando maiúsculas, acentos e espaços. */
  normalizarNome: (nome: string) => string;
}

function paraMinutos(hora: string): number {
  const [h, m] = hora.split(":").map(Number);
  return h * 60 + m;
}

export async function gravarCronograma(
  validated: Pick<ValidationResult, "tasks" | "timelines" | "blocks" | "topicMatches">,
  opcoes: OpcoesGravacao,
): Promise<ContagemGravacao> {
  const { userId, hoje, buscarTopicoId, normalizarNome } = opcoes;
  const contagem: ContagemGravacao = {
    tarefas: { criadas: 0, atualizadas: 0, puladas: 0 },
    periodos: { criados: 0, atualizados: 0, pulados: 0 },
    blocos: { criados: 0, atualizados: 0, pulados: 0 },
  };
  const contarTarefa = (acao: "created" | "updated" | "skipped") => {
    if (acao === "created") contagem.tarefas.criadas++;
    else if (acao === "updated") contagem.tarefas.atualizadas++;
    else contagem.tarefas.puladas++;
  };

  // 1. Tarefas da aba Tarefas (biblioteca)
  for (const task of validated.tasks) {
    const result = await upsertStudyTaskByName({
      name: task.name,
      activity_type: task.activity_type,
      duration_min: task.duration_min,
      color: task.color,
      theme_rule: task.theme_rule,
    });
    contarTarefa(result.action);
  }

  // 2. Linha do tempo (aba Temas)
  // Vários tópicos no mesmo período viram UM período com todos os temas.
  const periodos = new Map<
    string,
    { period_type: "week" | "month"; period_start: string; themes: string[]; topic_ids: string[] }
  >();
  for (const timeline of validated.timelines) {
    const chavePeriodo = `${timeline.period_type}::${timeline.period_start}`;
    if (!periodos.has(chavePeriodo)) {
      periodos.set(chavePeriodo, {
        period_type: timeline.period_type,
        period_start: timeline.period_start,
        themes: [],
        topic_ids: [],
      });
    }
    const periodo = periodos.get(chavePeriodo)!;

    // Sem Tópico, o tema é a própria disciplina. Revisão/simulado/questões entram só como texto.
    const textoTema = textoDoTema(timeline);
    if (!periodo.themes.some((t) => normalizarNome(t) === normalizarNome(textoTema))) {
      periodo.themes.push(textoTema);
    }

    // Só liga a um tópico quando há Tópico e ele não é uma atividade.
    if (!timeline.topic || temaEhSoTexto(timeline)) continue;

    // Primeiro pela disciplina + tópico; se não achar, pelo nome exato do tópico
    const topicId =
      buscarTopicoId(timeline.discipline, timeline.topic) ??
      validated.topicMatches.get(timeline.topic);
    if (topicId && !periodo.topic_ids.includes(topicId)) {
      periodo.topic_ids.push(topicId);
    }
  }

  for (const periodo of periodos.values()) {
    const result = await upsertStudyThemeTimeline(periodo);
    if (result.created_at === result.updated_at) contagem.periodos.criados++;
    else contagem.periodos.atualizados++;
  }

  // 3. Blocos da aba Rotina — cada um precisa de uma tarefa (criada ou reaproveitada)
  for (const block of validated.blocks) {
    const tarefa = tarefaDoBlocoRotina(block);

    // Proteção de legado: importações antigas davam outro nome à mesma tarefa
    // ("Teoria - Anatomia", "Theory - Anatomia", "Pausa - Almoço", "Break - Almoço").
    // Tenta todos os nomes antigos, em ordem, e renomeia a primeira tarefa encontrada.
    // Se a antiga existe e a nova ainda não, renomeia a antiga em vez de criar outra —
    // assim os blocos já ligados a ela continuam valendo e nada fica duplicado.
    if (tarefa.nomesAntigos.length > 0) {
      const jaExisteNova = await findStudyTaskByName(userId, tarefa.nome);
      if (!jaExisteNova) {
        for (const nomeAntigo of tarefa.nomesAntigos) {
          const tarefaAntiga = await findStudyTaskByName(userId, nomeAntigo);
          if (tarefaAntiga) {
            await updateStudyTask(tarefaAntiga.id, { name: tarefa.nome });
            break;
          }
        }
      }
    }

    const taskResult = await upsertStudyTaskByName({
      name: tarefa.nome,
      activity_type: tarefa.activity_type,
      duration_min: Math.round(paraMinutos(block.end_time) - paraMinutos(block.start_time) || 60),
      color: block.color ?? "#3B82F6",
      theme_rule: tarefa.theme_rule,
    });
    contarTarefa(taskResult.action);

    // Se já existe um bloco ativo igual (mesma tarefa, dia e horário de início),
    // reaproveita ele em vez de criar outro — assim importar de novo não duplica a rotina.
    const inicioHHMM = block.start_time.slice(0, 5);
    const ativo = await findActiveWeeklyBlock(taskResult.task.id, block.weekday, inicioHHMM, hoje);
    const blockResult = await upsertStudyWeeklyBlock({
      task_id: taskResult.task.id,
      weekday: block.weekday,
      start_time: inicioHHMM,
      end_time: block.end_time.slice(0, 5),
      effective_from: ativo?.effective_from ?? hoje,
    });
    if (blockResult.action === "created") contagem.blocos.criados++;
    else if (blockResult.action === "updated") contagem.blocos.atualizados++;
    else contagem.blocos.pulados++;
  }

  return contagem;
}
