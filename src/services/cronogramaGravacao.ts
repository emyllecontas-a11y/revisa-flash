// src/services/cronogramaGravacao.ts
// Grava no banco local o cronograma já validado: tarefas, linha do tempo de temas e blocos da rotina.
// Saiu de dentro do CronogramaImportModal para poder ser testado (inclusive "importar duas vezes").
// Não cria disciplinas nem tópicos — isso é feito antes, só a partir da aba Temas.

import {
  tarefaDoBlocoRotina,
  temaEhSoTexto,
  textoDoTema,
  type CronogramaBlock,
  type ValidationResult,
} from "./cronogramaImporter";
import {
  upsertStudyTaskByName,
  upsertStudyWeeklyBlock,
  upsertStudyThemeTimeline,
  upsertStudyDailyLesson,
  findActiveWeeklyBlock,
  findStudyTaskByName,
  updateStudyTask,
  ajustarInicioDoPlano,
  type AjusteInicioPlano,
} from "./studyPlanService";
import { normalizarChave, resolverApelido } from "@/lib/cronogramaApelidos";
import type { StudyThemeEntry } from "@/types/study-plan";

export interface ContagemGravacao {
  tarefas: { criadas: number; atualizadas: number; puladas: number };
  periodos: { criados: number; atualizados: number; pulados: number };
  blocos: { criados: number; atualizados: number; pulados: number };
  aulas: { criadas: number; atualizadas: number; puladas: number };
  /** Preenchido quando o plano tem data de início: blocos ajustados/encerrados. */
  ajusteInicio?: AjusteInicioPlano;
}

export interface OpcoesGravacao {
  userId: string;
  /** Data de hoje no formato AAAA-MM-DD (usada como início dos blocos novos). */
  hoje: string;
  /** Acha o id do tópico na aba Conteúdos pela disciplina + tópico (ou undefined). */
  buscarTopicoId: (disciplina: string, topico: string) => string | undefined;
  /** Compara nomes ignorando maiúsculas, acentos e espaços. */
  normalizarNome: (nome: string) => string;
  /** Encerra (effective_until = dia anterior ao início) os blocos ativos que não estão na planilha. Nada é apagado. */
  encerrarBlocosAntigos?: boolean;
}

/**
 * Chaves dos blocos do arquivo, para o preview dizer quantos blocos antigos serão encerrados.
 * Considera também os nomes que importações antigas davam à mesma tarefa (serão renomeados, não encerrados).
 */
export function chavesDosBlocosDoArquivo(blocks: ReadonlyArray<CronogramaBlock>): {
  tarefas: Set<string>;
  blocos: Set<string>;
} {
  const tarefas = new Set<string>();
  const blocos = new Set<string>();
  for (const block of blocks) {
    const t = tarefaDoBlocoRotina(block);
    for (const nome of [t.nome, ...t.nomesAntigos]) {
      tarefas.add(normalizarChave(nome));
      blocos.add(`${normalizarChave(nome)}|${block.weekday}|${block.start_time.slice(0, 5)}`);
    }
  }
  return { tarefas, blocos };
}

function paraMinutos(hora: string): number {
  const [h, m] = hora.split(":").map(Number);
  return h * 60 + m;
}

export async function gravarCronograma(
  validated: Pick<ValidationResult, "tasks" | "timelines" | "blocks" | "topicMatches"> &
    Partial<Pick<ValidationResult, "aulas" | "inicioDoPlano">>,
  opcoes: OpcoesGravacao,
): Promise<ContagemGravacao> {
  const { userId, hoje, buscarTopicoId, normalizarNome } = opcoes;
  // O plano vale a partir do início dos Temas (e não do dia em que a planilha foi importada).
  const inicioDosBlocos = validated.inicioDoPlano ?? hoje;
  const idsBlocosDoArquivo = new Set<string>();
  const contagem: ContagemGravacao = {
    tarefas: { criadas: 0, atualizadas: 0, puladas: 0 },
    periodos: { criados: 0, atualizados: 0, pulados: 0 },
    blocos: { criados: 0, atualizados: 0, pulados: 0 },
    aulas: { criadas: 0, atualizadas: 0, puladas: 0 },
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
    {
      period_type: "week" | "month";
      period_start: string;
      themes: string[];
      topic_ids: string[];
      entries: StudyThemeEntry[];
    }
  >();
  for (const timeline of validated.timelines) {
    const chavePeriodo = `${timeline.period_type}::${timeline.period_start}`;
    if (!periodos.has(chavePeriodo)) {
      periodos.set(chavePeriodo, {
        period_type: timeline.period_type,
        period_start: timeline.period_start,
        themes: [],
        topic_ids: [],
        entries: [],
      });
    }
    const periodo = periodos.get(chavePeriodo)!;

    // Sem Tópico, o tema é a própria disciplina. Revisão/simulado/questões entram só como texto.
    const textoTema = textoDoTema(timeline);
    if (!periodo.themes.some((t) => normalizarNome(t) === normalizarNome(textoTema))) {
      periodo.themes.push(textoTema);
    }

    // Só liga a um tópico quando há Tópico e ele não é uma atividade.
    let topicIdDaLinha: string | null = null;
    if (timeline.topic && !temaEhSoTexto(timeline)) {
      // Primeiro pela disciplina + tópico; se não achar, pelo nome exato do tópico
      topicIdDaLinha =
        buscarTopicoId(timeline.discipline, timeline.topic) ??
        validated.topicMatches.get(timeline.topic) ??
        null;
      if (topicIdDaLinha && !periodo.topic_ids.includes(topicIdDaLinha)) {
        periodo.topic_ids.push(topicIdDaLinha);
      }
    }

    // Tema POR DISCIPLINA: guarda qual disciplina é dona de cada tópico (antes isso se perdia).
    const jaTem = periodo.entries.some(
      (e) =>
        normalizarNome(e.discipline) === normalizarNome(timeline.discipline) &&
        normalizarNome(e.topic ?? "") === normalizarNome(timeline.topic ?? ""),
    );
    if (!jaTem) {
      periodo.entries.push({
        discipline: timeline.discipline,
        topic: timeline.topic?.trim() || null,
        topic_id: topicIdDaLinha,
      });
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
      // Disciplina da tarefa: é com ela que o app mostra só o tema/aula DAQUELA disciplina.
      discipline: tarefa.activity_type === "break" ? null : resolverApelido(String(block.discipline ?? "").trim()) || null,
    });
    contarTarefa(taskResult.action);

    // Se já existe um bloco ativo igual (mesma tarefa, dia e horário de início),
    // reaproveita ele em vez de criar outro — assim importar de novo não duplica a rotina.
    const inicioHHMM = block.start_time.slice(0, 5);
    const ativo = await findActiveWeeklyBlock(taskResult.task.id, block.weekday, inicioHHMM, inicioDosBlocos);
    const blockResult = await upsertStudyWeeklyBlock({
      task_id: taskResult.task.id,
      weekday: block.weekday,
      start_time: inicioHHMM,
      end_time: block.end_time.slice(0, 5),
      effective_from: ativo?.effective_from ?? inicioDosBlocos,
    });
    idsBlocosDoArquivo.add(blockResult.block.id);
    if (blockResult.action === "created") contagem.blocos.criados++;
    else if (blockResult.action === "updated") contagem.blocos.atualizados++;
    else contagem.blocos.pulados++;
  }

  // 4. Aulas por dia (aba Aulas, opcional)
  for (const aula of validated.aulas ?? []) {
    // "Geometria espacial - prismas" liga ao tópico "Geometria espacial" quando o nome inteiro não existe.
    const candidatos = aula.topic
      ? [aula.topic, ...aula.topic.split(/\s+[-–—]\s+/).slice(0, 1).filter((t) => t && t !== aula.topic)]
      : [];
    let topicId: string | null = null;
    for (const nome of candidatos) {
      topicId = buscarTopicoId(aula.discipline, nome) ?? validated.topicMatches.get(nome) ?? null;
      if (topicId) break;
    }
    const r = await upsertStudyDailyLesson({
      date: aula.date,
      discipline: aula.discipline,
      topic: aula.topic,
      description: aula.description,
      topic_id: topicId,
    });
    if (r.action === "created") contagem.aulas.criadas++;
    else if (r.action === "updated") contagem.aulas.atualizadas++;
    else contagem.aulas.puladas++;
  }

  // 5. Início do plano: blocos antigos deixam de valer antes do início (não aparecem como "Atrasada")
  if (validated.inicioDoPlano) {
    contagem.ajusteInicio = await ajustarInicioDoPlano(userId, validated.inicioDoPlano, {
      idsBlocosDoArquivo,
      encerrarAntigos: opcoes.encerrarBlocosAntigos === true,
    });
  }

  return contagem;
}
