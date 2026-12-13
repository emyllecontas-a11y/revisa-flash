import * as XLSX from 'xlsx';
import { getDb } from '@/lib/db';
import { ACTIVITY_TYPE_LABELS, type ActivityType } from '@/types/study-plan';
import { ehGrupo, ehAtividade, resolverApelido, mensagemErroGrupo, normalizarChave } from '@/lib/cronogramaApelidos';

export interface CronogramaTask {
  name: string;
  activity_type: string;
  duration_min: number;
  color: string;
  theme_rule: string;
}

export interface CronogramaTimeline {
  period_type: 'week' | 'month';
  period_start: string;
  discipline: string;
  /** Opcional: quando a disciplina já é o tema da semana (ex.: Periodontia), fica vazio. */
  topic?: string;
}

export interface CronogramaBlock {
  weekday: number;
  start_time: string;
  end_time: string;
  discipline: string;
  topic?: string;
  activity_type: string;
  color?: string;
}

/** Uma linha da aba "Aulas": o que assistir/fazer em um dia para uma disciplina. */
export interface CronogramaAula {
  date: string; // AAAA-MM-DD
  discipline: string;
  topic: string;
  description: string;
}

export interface CronogramaImportado {
  tasks: CronogramaTask[];
  timelines: CronogramaTimeline[];
  blocks: CronogramaBlock[];
  /** Aba "Aulas" (opcional). */
  aulas?: CronogramaAula[];
  warnings: string[];
  errors: string[];
}

export interface ValidationResult {
  tasks: CronogramaTask[];
  timelines: CronogramaTimeline[];
  blocks: CronogramaBlock[];
  aulas?: CronogramaAula[];
  /** Primeira data do plano (menor início de período da aba Temas). Os blocos da Rotina passam a valer a partir dela. */
  inicioDoPlano?: string | null;
  warnings: string[];
  errors: string[];
  topicMatches: Map<string, string>;
  topicMisses: string[];
}

export interface ImportPreview {
  taskCount: number;
  /** Número de LINHAS da aba Temas (um período com vários tópicos ocupa várias linhas). */
  timelineCount: number;
  /** Número de períodos DISTINTOS (semana/mês) da aba Temas. */
  periodCount: number;
  /** Ex.: "15 semanas, de 07/12/2026 a 21/03/2027". */
  periodSummary: string;
  blockCount: number;
  /** Número de linhas da aba Aulas (0 quando a planilha não tem essa aba). */
  lessonCount?: number;
  /** Data em que o plano começa (AAAA-MM-DD), ou null se a planilha não tem Temas. */
  planStart?: string | null;
  topicMatchCount: number;
  topicMissCount: number;
  warnings: string[];
  errors: string[];
}

export interface ImportResult {
  created: { tasks: number; timelines: number; blocks: number; lessons?: number };
  updated: { tasks: number; timelines: number; blocks: number; lessons?: number };
  skipped: { tasks: number; timelines: number; blocks: number; lessons?: number };
  /** Ajuste dos blocos antigos feito junto com a importação. */
  planAdjust?: { blocosAjustados: number; blocosEncerrados: number };
  errors: string[];
}

const DIA_TO_WEEKDAY: Record<string, number> = {
  'domingo': 0, 'segunda': 1, 'segunda-feira': 1,
  'terca': 2, 'terça': 2, 'terca-feira': 2, 'terça-feira': 2,
  'quarta': 3, 'quarta-feira': 3, 'quinta': 4, 'quinta-feira': 4,
  'sexta': 5, 'sexta-feira': 5, 'sabado': 6, 'sábado': 6,
};

type RegraTema = 'period' | 'all' | 'none';

/** Minúsculas, sem acento e com espaços colapsados — "  Questões " e "questoes" viram a mesma coisa. */
function normalizarTexto(v: unknown): string {
  return String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
}

// Palavras aceitas na planilha (já normalizadas). Os valores internos continuam em inglês.
// O inglês antigo (theory, questions...) segue aceito para não quebrar planilhas já preenchidas.
// Usa Map (e não objeto) para que palavras como "constructor" não casem por engano.
const ATIVIDADE_POR_PALAVRA = new Map<string, ActivityType>([
  ['teoria', 'theory'], ['questoes', 'questions'], ['questao', 'questions'], ['revisao', 'review'],
  ['flashcards', 'cards'], ['flashcard', 'cards'], ['simulado', 'exam'], ['pausa', 'break'],
  ['outro', 'other'], ['outra', 'other'],
  ['theory', 'theory'], ['questions', 'questions'], ['review', 'review'], ['cards', 'cards'],
  ['exam', 'exam'], ['break', 'break'], ['other', 'other'],
]);

const REGRA_TEMA_POR_PALAVRA = new Map<string, RegraTema>([
  ['do periodo', 'period'], ['periodo', 'period'], ['tema do periodo', 'period'],
  ['todos', 'all'], ['todas', 'all'], ['todos os temas', 'all'],
  ['nenhum', 'none'], ['nenhuma', 'none'], ['sem tema', 'none'],
  ['period', 'period'], ['all', 'all'], ['none', 'none'],
]);

const DICA_ATIVIDADES = 'Use: Teoria, Questões, Revisão, Flashcards, Simulado, Pausa ou Outro.';
const DICA_REGRA_TEMA = 'Use: do período, todos ou nenhum.';

/** Converte a palavra da planilha para o valor interno. Vazio usa o padrão (se houver); desconhecido devolve null. */
export function normalizarAtividade(valor: unknown, padrao?: ActivityType): ActivityType | null {
  const chave = normalizarTexto(valor);
  if (chave === '') return padrao ?? null;
  return ATIVIDADE_POR_PALAVRA.get(chave) ?? null;
}

/** Idem para a regra de tema. Vazio usa o padrão (se houver); desconhecido devolve null. */
export function normalizarRegraTema(valor: unknown, padrao?: RegraTema): RegraTema | null {
  const chave = normalizarTexto(valor);
  if (chave === '') return padrao ?? null;
  return REGRA_TEMA_POR_PALAVRA.get(chave) ?? null;
}

/**
 * Nome da tarefa criada para um bloco da Rotina, em português: "Anatomia - Teoria".
 * Se a disciplina é a própria atividade ("Revisão" + revisão, "Simulado" + simulado),
 * devolve só o rótulo, para não gerar "Revisão - Revisão".
 */
export function montarNomeTarefa(activityType: string, disciplina: string): string {
  const rotulo = ACTIVITY_TYPE_LABELS[activityType as ActivityType] ?? activityType;
  const disc = String(disciplina ?? '').trim();
  if (disc === '' || normalizarTexto(disc) === normalizarTexto(rotulo)) return rotulo;
  return `${disc} - ${rotulo}`;
}

/** Formato português anterior (atividade antes): "Teoria - Anatomia", "Revisão - Revisão". Só para achar tarefas antigas. */
export function montarNomeTarefaAnterior(activityType: string, disciplina: string): string {
  const rotulo = ACTIVITY_TYPE_LABELS[activityType as ActivityType] ?? activityType;
  return `${rotulo} - ${disciplina}`;
}

/** Nome que o importador usava antes (inglês, capitalizado): "Theory - Anatomia". Só para achar tarefas antigas. */
export function montarNomeTarefaLegado(activityType: string, disciplina: string): string {
  return `${activityType.charAt(0).toUpperCase() + activityType.slice(1)} - ${disciplina}`;
}

/** Como um bloco da aba Rotina vira tarefa na biblioteca. */
export interface TarefaDoBloco {
  /** Nome da tarefa que o bloco usa. */
  nome: string;
  /** Nomes que importações antigas davam a essa mesma tarefa (para renomear em vez de duplicar). */
  nomesAntigos: string[];
  activity_type: string;
  theme_rule: RegraTema;
}

/**
 * Decide o nome e a regra de tema da tarefa de um bloco da Rotina.
 * - Pausa: nome simples, igual ao escrito na coluna Disciplina ("Almoço", "Pausa"), sem tema.
 * - Demais: "Anatomia - Teoria", com o tema do período.
 * A Rotina nunca cria disciplina nem tópico: o texto da coluna Disciplina serve só para dar nome à tarefa.
 */
export function tarefaDoBlocoRotina(block: Pick<CronogramaBlock, 'activity_type' | 'discipline'>): TarefaDoBloco {
  const disciplina = String(block.discipline ?? '').trim();

  if (block.activity_type === 'break') {
    const nome = disciplina || ACTIVITY_TYPE_LABELS.break;
    const nomesAntigos = [montarNomeTarefaAnterior('break', nome), montarNomeTarefaLegado('break', nome)];
    return {
      nome,
      nomesAntigos: filtrarNomesAntigos(nome, nomesAntigos),
      activity_type: 'break',
      theme_rule: 'none',
    };
  }

  const nome = montarNomeTarefa(block.activity_type, disciplina);
  const nomesAntigos = [
    montarNomeTarefaAnterior(block.activity_type, disciplina),
    montarNomeTarefaLegado(block.activity_type, disciplina),
  ];
  return {
    nome,
    nomesAntigos: filtrarNomesAntigos(nome, nomesAntigos),
    activity_type: block.activity_type,
    theme_rule: 'period',
  };
}

/** Tira dos nomes antigos os que são iguais ao novo (sem diferenciar maiúsculas) e os repetidos. */
function filtrarNomesAntigos(nome: string, antigos: string[]): string[] {
  const vistos = new Set<string>([nome.toLowerCase()]);
  const resultado: string[] = [];
  for (const antigo of antigos) {
    const chave = antigo.toLowerCase();
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    resultado.push(antigo);
  }
  return resultado;
}

/**
 * O que deve ser conferido contra a aba Conteúdos (para sugerir disciplinas/tópicos novos).
 * SÓ a aba Temas entra aqui. A aba Rotina fica de fora de propósito:
 * blocos como Pausa, Almoço, Reforço ou Fechamento não são disciplinas.
 */
export function montarEntradasConteudo(
  validated: Pick<ValidationResult, 'timelines'>,
): Array<{ disciplina: string; topico?: string }> {
  const entradas: Array<{ disciplina: string; topico?: string }> = [];
  for (const tl of validated.timelines) {
    // Grupo (Odontologia, SUS/EBSERH...) nunca vira disciplina. O erro aparece no preview.
    if (ehGrupo(tl.discipline)) continue;
    // Linha de atividade (revisão, simulado, questões) é só texto do tema: nunca vira conteúdo novo.
    if (ehAtividade(tl.discipline)) continue;

    const topico = tl.topic?.trim();
    entradas.push({
      disciplina: resolverApelido(tl.discipline),
      topico: topico && !ehAtividade(topico) ? topico : undefined,
    });
  }
  return entradas;
}

/** O Tópico só repete o nome da disciplina (ignora maiúsculas, acentos e apelidos)? Então não é um assunto de verdade. */
export function topicoRepeteDisciplina(topico: string, disciplina: string): boolean {
  const t = normalizarChave(topico);
  if (!t) return false;
  return t === normalizarChave(disciplina) || t === normalizarChave(resolverApelido(disciplina));
}

/** A linha da aba Temas é só texto do tema (revisão, simulado, questões...)? Então não liga a nenhum tópico. */
export function temaEhSoTexto(tl: Pick<CronogramaTimeline, 'discipline' | 'topic'>): boolean {
  return ehAtividade(tl.discipline) || ehAtividade(tl.topic);
}

/** Texto do tema da semana/mês: o Tópico, ou a própria disciplina quando não há Tópico. */
export function textoDoTema(tl: Pick<CronogramaTimeline, 'discipline' | 'topic'>): string {
  return tl.topic?.trim() || tl.discipline;
}

async function readExcelFile(file: File): Promise<{ rotina: any[][]; temas: any[][]; tarefas: any[][]; aulas: any[][] }> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });

  const rotinaSheet = workbook.Sheets['Rotina'];
  const temasSheet = workbook.Sheets['Temas'];
  const tarefasSheet = workbook.Sheets['Tarefas'];

  if (!rotinaSheet || !temasSheet || !tarefasSheet) {
    throw new Error('Template inválido: faltam abas "Rotina", "Temas" ou "Tarefas"');
  }

  return {
    rotina: XLSX.utils.sheet_to_json(rotinaSheet, { header: 1 }) as any[][],
    temas: XLSX.utils.sheet_to_json(temasSheet, { header: 1 }) as any[][],
    tarefas: XLSX.utils.sheet_to_json(tarefasSheet, { header: 1 }) as any[][],
    // A aba "Aulas" é opcional: planilhas antigas (sem ela) continuam importando normalmente.
    aulas: workbook.Sheets['Aulas']
      ? (XLSX.utils.sheet_to_json(workbook.Sheets['Aulas'], { header: 1 }) as any[][])
      : [],
  };
}

function normalizeTime(time: any): string {
  if (time === null || time === undefined || time === '') return '';
  const pad = (n: number) => String(n).padStart(2, '0');

  // Célula formatada como hora no Excel chega como fração do dia (ex.: 0.3125 = 07:30)
  if (typeof time === 'number' && time >= 0 && time < 1) {
    const totalSeg = Math.round(time * 86400);
    const h = Math.floor(totalSeg / 3600);
    const m = Math.floor((totalSeg % 3600) / 60);
    const s = totalSeg % 60;
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
  }

  const str = String(time).trim();
  const match = str.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) {
    throw new Error(`Horário inválido: "${time}". Use formato HH:MM ou HH:MM:SS`);
  }
  const h = Number(match[1]);
  const m = Number(match[2]);
  const s = match[3] ? Number(match[3]) : 0;
  if (h > 23 || m > 59 || s > 59) {
    throw new Error(`Horário inválido: "${time}". Use formato HH:MM ou HH:MM:SS`);
  }
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

function normalizeDate(date: any): string {
  if (!date) return '';
  if (typeof date === 'number') {
    // Número de série do Excel, calculado em UTC para não "voltar um dia" por fuso horário
    const excelEpochUTC = Date.UTC(1899, 11, 30);
    const actualDate = new Date(excelEpochUTC + Math.floor(date) * 86400000);
    return actualDate.toISOString().split('T')[0];
  }
  const str = String(date).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const match = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (match) {
    const [, day, month, year] = match;
    return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  }
  throw new Error(`Data inválida: "${date}". Use formato YYYY-MM-DD ou DD/MM/YYYY`);
}

function normalizePeriodType(v: string): 'week' | 'month' | null {
  const lower = String(v).toLowerCase().trim();
  if (lower === 'week' || lower === 'semana') return 'week';
  if (lower === 'month' || lower === 'mês' || lower === 'mes') return 'month';
  return null;
}

const NOMES_DIA_SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

/** Lê "AAAA-MM-DD" como data em UTC (sem depender do fuso do computador). Lança erro se o dia não existir (ex.: 2026-02-30). */
function lerDataIso(iso: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) throw new Error(`Data inválida: "${iso}". Use formato YYYY-MM-DD ou DD/MM/YYYY`);
  const [ano, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) {
    throw new Error(`Data inválida: "${iso}". Esse dia não existe no calendário.`);
  }
  return d;
}

function formatarIso(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}

/** Soma dias a uma data "AAAA-MM-DD" e devolve "AAAA-MM-DD". Cálculo em UTC: não muda de dia por causa do fuso. */
export function somarDiasIso(iso: string, dias: number): string {
  const d = lerDataIso(iso);
  d.setUTCDate(d.getUTCDate() + dias);
  return formatarIso(d);
}

/** Segunda-feira da semana da data. Domingo pertence à semana que termina nele (2026-12-13 → 2026-12-07). */
export function segundaDaSemana(iso: string): string {
  const d = lerDataIso(iso);
  const dia = d.getUTCDay(); // 0 = domingo
  d.setUTCDate(d.getUTCDate() + (dia === 0 ? -6 : 1 - dia));
  return formatarIso(d);
}

/** Dia 1 do mês da data (2026-12-25 → 2026-12-01). */
export function primeiroDiaDoMes(iso: string): string {
  const d = lerDataIso(iso);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

/** "2026-12-07" → "07/12/2026" */
export function formatarDataBR(iso: string): string {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

function nomeDoDia(iso: string): string {
  return NOMES_DIA_SEMANA[lerDataIso(iso).getUTCDay()];
}

/** Linhas de exemplo que já vêm no template — são ignoradas se a pessoa esquecer de apagar. */
const EXEMPLOS_TEMPLATE = new Set([
  'rotina|segunda|07:15|08:45|português|sílaba e fonética',
  'rotina|terça|09:00|10:15|raciocínio lógico|estruturas lógicas',
  'temas|2026-09-21|semana|português|sílaba e fonética',
  'temas|2026-09-21|mês|matemática|teoria dos conjuntos',
  // Template novo: o exemplo de mês começa no dia 1 (o de cima é do template antigo).
  'temas|2026-09-01|mês|matemática|teoria dos conjuntos',
]);
const chaveExemplo = (...partes: any[]) => partes.map(p => String(p ?? '').toLowerCase().trim()).join('|');

export async function parseCronogramaExcel(file: File): Promise<CronogramaImportado> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const tasks: CronogramaTask[] = [];
  const timelines: CronogramaTimeline[] = [];
  const blocks: CronogramaBlock[] = [];
  const aulas: CronogramaAula[] = [];

  try {
    const { rotina, temas, tarefas, aulas: aulasRows } = await readExcelFile(file);

    for (let i = 2; i < rotina.length; i++) {
      const row = rotina[i];
      if (!row || row.length === 0) continue;
      const [dia, inicio, fim, disciplina, topico, atividade, cor] = row;

      if (dia && inicio && fim && !disciplina) {
        // Antes era só aviso amarelo e o bloco sumia em silêncio. Agora é erro vermelho.
        errors.push(
          `Linha ${i + 1} da aba Rotina: a Disciplina está vazia. Escreva a disciplina do bloco ` +
            `(para Odontologia, escreva "Odontologia" na coluna Disciplina). Sem isso o bloco não seria importado.`,
        );
        continue;
      }

      if (!dia || !inicio || !fim || !disciplina) {
        warnings.push(`Linha ${i + 1} da aba Rotina: campos obrigatórios faltando`);
        continue;
      }

      if (EXEMPLOS_TEMPLATE.has(chaveExemplo('rotina', dia, inicio, fim, disciplina, topico))) {
        warnings.push(`Linha ${i + 1} da aba Rotina: é a linha de exemplo do template — ignorada`);
        continue;
      }

      const diaLower = String(dia).toLowerCase().trim();
      const weekday = DIA_TO_WEEKDAY[diaLower];
      if (weekday === undefined) {
        errors.push(`Linha ${i + 1} da aba Rotina: dia inválido "${dia}".`);
        continue;
      }

      const activityType = normalizarAtividade(atividade, 'theory');
      if (!activityType) {
        errors.push(`Linha ${i + 1} da aba Rotina: atividade inválida "${atividade}". ${DICA_ATIVIDADES}`);
        continue;
      }

      try {
        const startTime = normalizeTime(inicio);
        const endTime = normalizeTime(fim);
        if (endTime <= startTime) {
          errors.push(`Linha ${i + 1} da aba Rotina: o fim (${endTime.slice(0, 5)}) precisa ser depois do início (${startTime.slice(0, 5)}).`);
          continue;
        }
        blocks.push({
          weekday,
          start_time: startTime,
          end_time: endTime,
          discipline: String(disciplina).trim(),
          topic: topico ? String(topico).trim() : undefined,
          activity_type: activityType,
          color: cor ? String(cor).trim() : undefined,
        });
      } catch (err: any) {
        errors.push(`Linha ${i + 1} da aba Rotina: ${err.message}`);
      }
    }

    for (let i = 2; i < temas.length; i++) {
      const row = temas[i];
      if (!row || row.length === 0) continue;
      const [periodoInicio, periodoFim, tipo, disciplina, topico] = row;

      // O Tópico é opcional: a linha vale só com início, tipo e disciplina.
      if (!periodoInicio || !tipo || !disciplina) {
        warnings.push(`Linha ${i + 1} da aba Temas: campos obrigatórios faltando`);
        continue;
      }

      if (EXEMPLOS_TEMPLATE.has(chaveExemplo('temas', periodoInicio, tipo, disciplina, topico))) {
        warnings.push(`Linha ${i + 1} da aba Temas: é a linha de exemplo do template — ignorada`);
        continue;
      }

      const periodType = normalizePeriodType(String(tipo).toLowerCase().trim());
      if (!periodType) {
        errors.push(`Linha ${i + 1} da aba Temas: tipo inválido "${tipo}". Use: semana ou mês`);
        continue;
      }

      try {
        const inicioDaPlanilha = normalizeDate(periodoInicio);
        let periodStart: string;

        if (periodType === 'week') {
          // O app trabalha com semanas de segunda a domingo: qualquer dia vira a segunda-feira da semana.
          periodStart = segundaDaSemana(inicioDaPlanilha);
          if (periodStart !== inicioDaPlanilha) {
            warnings.push(
              `Linha ${i + 1} da aba Temas: a semana começa em ${nomeDoDia(inicioDaPlanilha)} ${formatarDataBR(inicioDaPlanilha)}; ` +
              `usei a segunda-feira ${formatarDataBR(periodStart)}.`,
            );
          }

          // A data fim não é guardada: o app usa início + 6 dias. Se a planilha diz outra coisa, avisa.
          if (periodoFim) {
            let fimDaPlanilha: string | null = null;
            try {
              fimDaPlanilha = normalizeDate(periodoFim);
            } catch {
              warnings.push(`Linha ${i + 1} da aba Temas: a data fim "${periodoFim}" não é uma data válida — ignorada.`);
            }
            if (fimDaPlanilha) {
              const fimEsperado = somarDiasIso(inicioDaPlanilha, 6);
              if (fimDaPlanilha !== fimEsperado) {
                warnings.push(
                  `Linha ${i + 1} da aba Temas: a data fim (${formatarDataBR(fimDaPlanilha)}) não bate com início + 6 dias (${formatarDataBR(fimEsperado)}). ` +
                  `O app usa a semana de segunda a domingo (${formatarDataBR(periodStart)} a ${formatarDataBR(somarDiasIso(periodStart, 6))}).`,
                );
              }
            }
          }
        } else {
          // Mês: sempre dia 1.
          periodStart = primeiroDiaDoMes(inicioDaPlanilha);
        }

        timelines.push({
          period_type: periodType,
          period_start: periodStart,
          discipline: String(disciplina).trim(),
          // Tópico igual ao nome da disciplina (ex.: Periodontia / Periodontia) não é um assunto:
          // vira tema só da disciplina, em vez de sugerir um "tópico novo" com o mesmo nome.
          topic: topico && !topicoRepeteDisciplina(String(topico), String(disciplina))
            ? String(topico).trim()
            : undefined,
        });
      } catch (err: any) {
        errors.push(`Linha ${i + 1} da aba Temas: ${err.message}`);
      }
    }

    for (let i = 2; i < tarefas.length; i++) {
      const row = tarefas[i];
      if (!row || row.length === 0) continue;
      const [nome, tipo, duracao, cor, regraTema] = row;

      if (!nome || !tipo || !duracao) {
        warnings.push(`Linha ${i + 1} da aba Tarefas: campos obrigatórios faltando`);
        continue;
      }

      const activityType = normalizarAtividade(tipo);
      if (!activityType) {
        errors.push(`Linha ${i + 1} da aba Tarefas: tipo inválido "${tipo}". ${DICA_ATIVIDADES}`);
        continue;
      }

      const themeRule = normalizarRegraTema(regraTema, 'period');
      if (!themeRule) {
        errors.push(`Linha ${i + 1} da aba Tarefas: regra de tema inválida "${regraTema}". ${DICA_REGRA_TEMA}`);
        continue;
      }

      const durationMin = Number(duracao);
      if (isNaN(durationMin) || durationMin <= 0) {
        errors.push(`Linha ${i + 1} da aba Tarefas: duração inválida "${duracao}".`);
        continue;
      }

      tasks.push({
        name: String(nome).trim(),
        activity_type: activityType,
        duration_min: durationMin,
        color: cor ? String(cor).trim() : '#3B82F6',
        theme_rule: themeRule,
      });
    }

    // Aba "Aulas" (opcional): Data | Disciplina | Tópico | O que assistir/fazer
    for (let i = 2; i < aulasRows.length; i++) {
      const row = aulasRows[i];
      if (!row || row.length === 0) continue;
      const [data, disciplina, topico, descricao] = row;
      if (!data && !disciplina && !topico && !descricao) continue;

      if (!data || !disciplina) {
        warnings.push(`Linha ${i + 1} da aba Aulas: faltou a Data ou a Disciplina — linha ignorada`);
        continue;
      }
      if (!topico && !descricao) {
        warnings.push(`Linha ${i + 1} da aba Aulas: sem Tópico nem "O que assistir/fazer" — linha ignorada`);
        continue;
      }
      if (ehGrupo(String(disciplina))) {
        errors.push(
          `Linha ${i + 1} da aba Aulas: "${String(disciplina).trim()}" é um grupo. Escreva a disciplina específica ` +
            `(ex.: Periodontia, Legislação da EBSERH) — igual à aba Temas.`,
        );
        continue;
      }
      try {
        aulas.push({
          date: normalizeDate(data),
          discipline: resolverApelido(String(disciplina).trim()),
          topic: topico ? String(topico).trim() : '',
          description: descricao ? String(descricao).trim() : '',
        });
      } catch (err: any) {
        errors.push(`Linha ${i + 1} da aba Aulas: ${err.message}`);
      }
    }
  } catch (err: any) {
    errors.push(`Erro ao ler arquivo: ${err.message}`);
  }

  return { tasks, timelines, blocks, aulas, warnings, errors };
}

export async function validateCronograma(data: CronogramaImportado, userId: string): Promise<ValidationResult> {
  const warnings = [...data.warnings];
  const errors = [...data.errors];
  const topicMatches = new Map<string, string>();
  const topicMisses: string[] = [];

  // Só os tópicos da aba Temas são conferidos. Os da Rotina são apenas anotação do bloco
  // e não podem virar conteúdo novo, então não faz sentido avisar que "não foram encontrados".
  // Linhas de atividade (revisão, simulado, questões) e linhas sem Tópico não entram na conferência.
  const topicNames = new Set<string>();
  data.timelines.forEach(t => {
    if (t.topic && t.topic.trim() && !temaEhSoTexto(t)) topicNames.add(t.topic);
  });

  // Aba Temas: grupo na coluna Disciplina é ERRO; apelido vira o nome real da disciplina.
  const errosDeGrupo = new Set<string>();
  const timelines = data.timelines.map(t => {
    if (ehGrupo(t.discipline)) {
      errosDeGrupo.add(mensagemErroGrupo(t.discipline, t.period_start));
      return t;
    }
    if (ehAtividade(t.discipline)) return t;
    return { ...t, discipline: resolverApelido(t.discipline) };
  });
  errosDeGrupo.forEach(msg => errors.push(msg));

  try {
    const db = await getDb();
    const topicsResult = await db.topics.find({
      selector: { user_id: userId, isDeleted: { $ne: true } }
    }).exec();
    const topics = topicsResult.map((doc: any) => doc.toJSON());

    // Comparação exata ignorando maiúsculas, acentos e espaços extras.
    // (Antes aceitava "contém", o que ligava o tema ao tópico errado: "Ética" casava com "Bioética".)
    const norm = (v: string) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
    topicNames.forEach(name => {
      const alvo = norm(name);
      const match = topics.find(t => norm(t.name) === alvo);
      if (match) {
        topicMatches.set(name, match.id);
      } else {
        topicMisses.push(name);
        warnings.push(`Tópico "${name}" não encontrado nos seus Conteúdos — você pode criá-lo na seção "Conteúdos novos" abaixo.`);
      }
    });

    // Tópicos da aba Aulas: só ligam ao tópico quando existe. Se não existir, a aula aparece
    // normalmente (não vira aviso nem "conteúdo novo": o tópico da aula costuma ser o mesmo da aba Temas).
    (data.aulas ?? []).forEach(a => {
      const nome = a.topic?.trim();
      if (!nome || topicMatches.has(nome)) return;
      const principal = nome.split(/\s+[-–—]\s+/)[0];
      const match =
        topics.find(t => norm(t.name) === norm(nome)) ??
        (principal && principal !== nome ? topics.find(t => norm(t.name) === norm(principal)) : undefined);
      if (match) topicMatches.set(nome, match.id);
    });
  } catch (err: any) {
    errors.push(`Erro ao buscar tópicos: ${err.message}`);
  }

  const datasInicio = [
    ...timelines.map(t => t.period_start),
    ...(timelines.length === 0 ? (data.aulas ?? []).map(a => a.date) : []),
  ].sort();
  const inicioDoPlano = datasInicio.length > 0 ? datasInicio[0] : null;

  return {
    tasks: data.tasks,
    timelines,
    blocks: data.blocks,
    aulas: data.aulas ?? [],
    inicioDoPlano,
    warnings,
    errors,
    topicMatches,
    topicMisses,
  };
}

export interface ResumoPeriodos {
  semanas: number;
  meses: number;
  /** semanas + meses (períodos distintos). */
  total: number;
  /** Texto pronto para mostrar. */
  texto: string;
}

/** Último dia do mês da data "AAAA-MM-DD" (2026-12-01 → 2026-12-31). */
function ultimoDiaDoMesIso(iso: string): string {
  const d = lerDataIso(iso);
  return formatarIso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)));
}

/**
 * Resume os períodos da aba Temas contando períodos DISTINTOS (não linhas).
 * Semana: de segunda do primeiro período até o domingo do último. Mês: do dia 1 até o último dia do mês.
 * Ex.: "15 semanas, de 07/12/2026 a 21/03/2027".
 */
export function resumirPeriodos(
  timelines: ReadonlyArray<Pick<CronogramaTimeline, 'period_type' | 'period_start'>>,
): ResumoPeriodos {
  const semanas = new Set<string>();
  const meses = new Set<string>();
  for (const t of timelines) {
    (t.period_type === 'month' ? meses : semanas).add(t.period_start);
  }

  const partes: string[] = [];

  if (semanas.size > 0) {
    const ordenadas = [...semanas].sort();
    const primeira = ordenadas[0];
    const ultima = ordenadas[ordenadas.length - 1];
    const esperadas = Math.round((lerDataIso(ultima).getTime() - lerDataIso(primeira).getTime()) / (7 * 86400000)) + 1;
    const n = semanas.size;
    partes.push(
      `${n} ${n === 1 ? 'semana' : 'semanas'}, de ${formatarDataBR(primeira)} a ${formatarDataBR(somarDiasIso(ultima, 6))}` +
        (esperadas > n ? ' (há semanas sem tema no meio)' : ''),
    );
  }

  if (meses.size > 0) {
    const ordenados = [...meses].sort();
    const primeiro = ordenados[0];
    const ultimo = ordenados[ordenados.length - 1];
    const a = lerDataIso(primeiro);
    const b = lerDataIso(ultimo);
    const esperados = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth()) + 1;
    const n = meses.size;
    partes.push(
      `${n} ${n === 1 ? 'mês' : 'meses'}, de ${formatarDataBR(primeiro)} a ${formatarDataBR(ultimoDiaDoMesIso(ultimo))}` +
        (esperados > n ? ' (há meses sem tema no meio)' : ''),
    );
  }

  return {
    semanas: semanas.size,
    meses: meses.size,
    total: semanas.size + meses.size,
    texto: partes.length > 0 ? partes.join('; ') : 'Nenhum período de temas na planilha',
  };
}

/**
 * Conta o que a importação fez, em português: "3 novas, 1 atualizada, 2 sem mudança".
 * genero "f" = tarefas (novas/atualizadas); "m" = períodos e blocos (novos/atualizados).
 */
export function descreverContagem(criados: number, atualizados: number, pulados: number, genero: 'm' | 'f'): string {
  const fem = genero === 'f';
  const flexionar = (n: number, raiz: string) => `${n} ${raiz}${fem ? 'a' : 'o'}${n === 1 ? '' : 's'}`;
  const partes: string[] = [];
  if (criados > 0) partes.push(flexionar(criados, 'nov'));
  if (atualizados > 0) partes.push(flexionar(atualizados, 'atualizad'));
  if (pulados > 0) partes.push(`${pulados} sem mudança`);
  return partes.length > 0 ? partes.join(', ') : 'nenhum';
}

export function buildImportPreview(validated: ValidationResult): ImportPreview {
  const resumo = resumirPeriodos(validated.timelines);
  return {
    taskCount: validated.tasks.length,
    timelineCount: validated.timelines.length,
    periodCount: resumo.total,
    periodSummary: resumo.texto,
    blockCount: validated.blocks.length,
    lessonCount: (validated.aulas ?? []).length,
    planStart: validated.inicioDoPlano ?? null,
    topicMatchCount: validated.topicMatches.size,
    topicMissCount: validated.topicMisses.length,
    warnings: validated.warnings,
    errors: validated.errors,
  };
}