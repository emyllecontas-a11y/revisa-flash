// src/services/rankingService.ts
import { getDb } from '@/lib/db';
import { getSupabaseWithToken } from '@/lib/supabaseClient';
import type { UserIndicators, Medal } from '@/components/ranking/types';
import { localDateStr } from '@/utils/date';

export interface RankingUser {
  id: string;
  name: string;
  avatar_url: string | null;
  avatar_tipo?: string | null; // 🔥 NOVO
  avatar_id?: string | null;   // 🔥 NOVO
  pontos: number;
  variacao: number;
  horasEstudadas: number;
  questoesResolvidas: number;
  simuladosRealizados: number;
  coroa?: string | null;
}

export interface ResultadoRanking {
  lista: RankingUser[];
  subiuDePosicao: boolean;
  posicaoAtual: number;
}

function getPeriodos() {
  const agora = new Date();
  const hojeInicio = new Date(agora); hojeInicio.setHours(0, 0, 0, 0);
  const semanaInicio = new Date(agora);
  const dia = agora.getDay() || 7;
  semanaInicio.setDate(agora.getDate() - dia + 1); semanaInicio.setHours(0, 0, 0, 0);
  const mesInicio = new Date(agora.getFullYear(), agora.getMonth(), 1);

  const dataRefIso = localDateStr(hojeInicio);

  return {
    hojeIso: hojeInicio.toISOString(),
    semanaIso: semanaInicio.toISOString(),
    mesIso: mesInicio.toISOString(),
    dataRefIso,
    refSemana: `${agora.getFullYear()}-W${Math.ceil((agora.getDate() + 6) / 7)}`,
    refMes: `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}`
  };
}

export async function calcularRanking(userIdLogado: string, periodo: 'semanal' | 'mensal'): Promise<ResultadoRanking> {
  const supabase = await getSupabaseWithToken();
  const { dataRefIso } = getPeriodos();

  // ═══════════════════════════════════════════════════════════════
  // 1) Chama a RPC que já agrega TUDO no servidor (inclui amigas)
  // ═══════════════════════════════════════════════════════════════
  let rankingRows: any[] = [];
  let rpcError: Error | null = null;

  try {
    const { data, error } = await supabase.rpc('calcular_ranking_comunidade', {
      p_user_id: userIdLogado,
      p_periodo: periodo,
    });

    if (error) {
      rpcError = new Error(error.message);
      console.error('[RANKING] RPC erro:', error);
    } else {
      rankingRows = data || [];
    }
  } catch (e) {
    rpcError = e instanceof Error ? e : new Error(String(e));
    console.error('[RANKING] RPC falhou (rede/offline):', rpcError);
  }

  // ═══════════════════════════════════════════════════════════════
  // 2) Fallback offline: se não tem rede e já temos lista cacheada no estado,
  //    o componente deve reusar a última lista boa. Aqui retornamos estado 'erro'
  //    (array vazio) para o componente tratar.
  // ═══════════════════════════════════════════════════════════════
  if (rpcError && rankingRows.length === 0) {
    console.warn('[RANKING] Offline sem cache — retornando erro');
    return { lista: [], subiuDePosicao: false, posicaoAtual: 0 };
  }

  // ═══════════════════════════════════════════════════════════════
  // 3) Montar rankingMap a partir do retorno da RPC
  //    (uma linha por usuária, pontos já prontos)
  // ═══════════════════════════════════════════════════════════════
  const rankingMap = new Map<string, RankingUser>();

  rankingRows.forEach((row: any) => {
    rankingMap.set(row.user_id, {
      id: row.user_id,
      name: 'Estudante', // será sobrescrito pelo profiles
      avatar_url: null,
      avatar_tipo: null,
      avatar_id: null,
      pontos: Number(row.pontos_totais) || 0,
      variacao: 0,
      horasEstudadas: Number(row.horas_estudadas) || 0,
      questoesResolvidas: Number(row.questoes_resolvidas) || 0,
      simuladosRealizados: Number(row.simulados_realizados) || 0,
      coroa: null,
    });
  });

  // Garantir que a usuária logada SEMPRE apareça (mesmo com 0 pontos)
  if (!rankingMap.has(userIdLogado)) {
    rankingMap.set(userIdLogado, {
      id: userIdLogado,
      name: 'Estudante',
      avatar_url: null,
      avatar_tipo: null,
      avatar_id: null,
      pontos: 0,
      variacao: 0,
      horasEstudadas: 0,
      questoesResolvidas: 0,
      simuladosRealizados: 0,
      coroa: null,
    });
  }

  // ═══════════════════════════════════════════════════════════════
  // 4) Buscar perfis (name, avatar_url, avatar_tipo, avatar_id)
  //    e medalhas (coroa) — MANTIDO IGUAL AO ORIGINAL
  // ═══════════════════════════════════════════════════════════════
  const medalhasCountMap = new Map<string, number>();
  try {
    const ids = Array.from(rankingMap.keys());

    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, name, avatar_url, avatar_tipo, avatar_id')
      .in('id', ids);

    if (profiles) {
      profiles.forEach((p: any) => {
        if (rankingMap.has(p.id)) {
          rankingMap.get(p.id)!.name = p.name || 'Estudante';
          rankingMap.get(p.id)!.avatar_url = p.avatar_url || null;
          rankingMap.get(p.id)!.avatar_tipo = p.avatar_tipo || 'foto';
          rankingMap.get(p.id)!.avatar_id = p.avatar_id || null;
        }
      });
    }

    const { data: medalhas } = await supabase
      .from('ranking_conquistas')
      .select('user_id')
      .eq('tipo', 'medalha')
      .in('user_id', ids);

    medalhas?.forEach((m: any) => {
      medalhasCountMap.set(m.user_id, (medalhasCountMap.get(m.user_id) || 0) + 1);
    });
  } catch (e) {
    console.warn('[RANKING] Erro ao buscar perfis/medalhas:', e);
  }

  // ═══════════════════════════════════════════════════════════════
  // 5) Filtrar (pontos > 0 OU é a usuária logada) e ordenar por pontos DESC
  //    — MANTIDO IGUAL AO ORIGINAL
  // ═══════════════════════════════════════════════════════════════
  const listaFinal = Array.from(rankingMap.values())
    .filter(u => u.pontos > 0 || u.id === userIdLogado)
    .sort((a, b) => b.pontos - a.pontos);

  // Coroa baseada no número de medalhas
  listaFinal.forEach(u => {
    const count = medalhasCountMap.get(u.id) || 0;
    if (count >= 7) u.coroa = 'diamante';
    else if (count >= 5) u.coroa = 'ouro';
    else if (count >= 3) u.coroa = 'prata';
    else if (count >= 1) u.coroa = 'bronze';
  });

  // ═══════════════════════════════════════════════════════════════
  // 6) Lógica de ranking_snapshots (variacao, subiuDePosicao, posicaoAtual,
  //    insert do snapshot do dia) — MANTIDO IGUAL AO ORIGINAL
  // ═══════════════════════════════════════════════════════════════
  let subiuDePosicao = false;
  let posicaoAtual = 0;

  const indexLogado = listaFinal.findIndex(u => u.id === userIdLogado);
  if (indexLogado !== -1) {
    posicaoAtual = indexLogado + 1;

    // Buscar snapshot anterior e inserir snapshot do dia (tratar erro 400 se tabelas não existirem)
    try {
      const { data: snapshotAnterior } = await supabase
        .from('ranking_snapshots')
        .select('posicao')
        .eq('user_id', userIdLogado)
        .eq('periodo_tipo', periodo)
        .order('data_referencia', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (snapshotAnterior) {
        const diferenca = snapshotAnterior.posicao - posicaoAtual;
        listaFinal[indexLogado].variacao = diferenca;
        if (diferenca > 0) subiuDePosicao = true;
      }

      const { data: snapHoje } = await supabase
        .from('ranking_snapshots')
        .select('id')
        .eq('user_id', userIdLogado)
        .eq('periodo_tipo', periodo)
        .eq('data_referencia', dataRefIso)
        .maybeSingle();

      if (!snapHoje) {
        await supabase.from('ranking_snapshots').insert({
          user_id: userIdLogado,
          periodo_tipo: periodo,
          data_referencia: dataRefIso,
          posicao: posicaoAtual,
          pontos: listaFinal[indexLogado].pontos,
        });
      }
    } catch (snapError) {
      console.warn('[RANKING] ranking_snapshots não disponível (tabela pode não existir):', snapError);
    }
  }

  // ═══════════════════════════════════════════════════════════════
  // 7) Log de debug
  // ═══════════════════════════════════════════════════════════════
  const meusPontos = listaFinal[indexLogado]?.pontos ?? 0;
  console.log(`[RANKING] membros=${listaFinal.length} minha_posicao=${posicaoAtual} meus_pontos=${meusPontos}`);

  return { lista: listaFinal, subiuDePosicao, posicaoAtual };
}

// Questões lançadas à mão (ex.: apostila). Simulados ficam de fora, pois contam à parte.
function questoesManuais(r: any): number {
  if (r.get('isDeleted') || r.get('source') === 'simulado') return 0;
  return Math.max(0, r.get('questionsCount') || 0);
}

export async function getIndicadoresReais(userId: string): Promise<UserIndicators> {
  const db = await getDb();
  const { hojeIso, semanaIso, mesIso } = getPeriodos();
  const records = await db.study_records.find({ selector: { user_id: userId } }).exec();
  const questoes = await db.banco_tentativas.find({ selector: { user_id: userId } }).exec();
  const simulados = await db.resultados_simulado.find({ selector: { user_id: userId } }).exec();

  let tempoDia = 0, tempoSemana = 0, tempoMes = 0;
  records.forEach(r => {
    const data = r.get('date'); const dur = r.get('duration') || 0;
    if (data >= hojeIso) tempoDia += dur;
    if (data >= semanaIso) tempoSemana += dur;
    if (data >= mesIso) tempoMes += dur;
  });

  let qDia = 0, qSemana = 0, qMes = 0;
  questoes.forEach(q => {
    const data = q.get('created_at');
    if (data >= hojeIso) qDia++;
    if (data >= semanaIso) qSemana++;
    if (data >= mesIso) qMes++;
  });

  records.forEach(r => {
    const data = r.get('date'); const n = questoesManuais(r);
    // compara só o dia, pois o registro pode não ter horário
    const dia = String(data).slice(0, 10);
    if (dia >= localDateStr(new Date(hojeIso))) qDia += n;
    if (dia >= localDateStr(new Date(semanaIso))) qSemana += n;
    if (dia >= localDateStr(new Date(mesIso))) qMes += n;
  });

  let sSemana = 0, sMes = 0;
  simulados.forEach(s => {
    const data = s.get('created_at');
    if (data >= semanaIso) sSemana++;
    if (data >= mesIso) sMes++;
  });

  return {
    tempo: { dia: tempoDia, semana: tempoSemana, mes: tempoMes },
    questoes: { dia: qDia, semana: qSemana, mes: qMes },
    simulados: { semana: sSemana, mes: sMes }
  };
}

export async function getMedalhas(userId: string): Promise<{ semanais: Medal[], mensais: Medal[] }> {
  const db = await getDb();
  const { semanaIso, mesIso, refSemana, refMes } = getPeriodos();
  const supabase = await getSupabaseWithToken();

  // Buscar histórico de conquistas (tratar erro 400 se tabelas não existirem)
  let conquistasPassadas = new Set<string>();
  try {
    const { data: historico, error: histError } = await supabase
      .from('ranking_conquistas')
      .select('conquista_id, periodo_referencia')
      .eq('user_id', userId);
    if (!histError && historico) {
      conquistasPassadas = new Set(historico.map(h => `${h.conquista_id}-${h.periodo_referencia}`));
    } else if (histError) {
      console.warn('[RANKING] ranking_conquistas não disponível (tabela pode não existir):', histError.message);
    }
  } catch (e) {
    console.warn('[RANKING] Falha ao buscar histórico de conquistas:', e);
  }

  const recordsSemana = await db.study_records.find({ selector: { user_id: userId, date: { $gte: semanaIso } } }).exec();
  const recordsMes = await db.study_records.find({ selector: { user_id: userId, date: { $gte: mesIso } } }).exec();
  const questoesSemana = await db.banco_tentativas.find({ selector: { user_id: userId, created_at: { $gte: semanaIso } } }).exec();
  const simuladosSemana = await db.resultados_simulado.find({ selector: { user_id: userId, created_at: { $gte: semanaIso } } }).exec();

  const diasEstudadosSemana = new Set(recordsSemana.map(r => r.get('date').split('T')[0])).size;
  const minEstudadosSemana = recordsSemana.reduce((acc, r) => acc + (r.get('duration') || 0), 0);
  const minEstudadosMes = recordsMes.reduce((acc, r) => acc + (r.get('duration') || 0), 0);

  const checarMedalha = async (id: string, ref: string, isConquistada: boolean, progresso: number) => {
    const chave = `${id}-${ref}`;
    const jaConquistada = conquistasPassadas.has(chave) || isConquistada;
    if (isConquistada && !conquistasPassadas.has(chave)) {
      try {
        await supabase.from('ranking_conquistas').insert({
          user_id: userId, tipo: 'medalha', conquista_id: id, periodo_tipo: ref.includes('W') ? 'semanal' : 'mensal', periodo_referencia: ref
        });
      } catch (insertError) {
        console.warn('[RANKING] Falha ao inserir conquista (tabela pode não existir):', insertError);
      }
    }
    return { conquistada: jaConquistada, progresso: jaConquistada ? 1 : progresso };
  };

  const s2 = await checarMedalha('relogio_firme', refSemana, minEstudadosSemana >= 720, minEstudadosSemana / 720);
  const diaInicio = localDateStr(new Date(semanaIso));
  const todosRegistros = await db.study_records.find({ selector: { user_id: userId } }).exec();
  const totalQuestoesSemana = questoesSemana.length + todosRegistros
    .filter(r => String(r.get('date')).slice(0, 10) >= diaInicio)
    .reduce((acc, r) => acc + questoesManuais(r), 0);
  const s3 = await checarMedalha('mira_certeira', refSemana, totalQuestoesSemana >= 100, totalQuestoesSemana / 100);
  const m2 = await checarMedalha('maratonista', refMes, minEstudadosMes >= 2880, minEstudadosMes / 2880);
  const s1 = await checarMedalha('chama_acesa', refSemana, diasEstudadosSemana >= 5, diasEstudadosSemana / 5);
  const s4 = await checarMedalha('simulado_semana', refSemana, simuladosSemana.length >= 1, simuladosSemana.length / 1);
  const m1 = await checarMedalha('constancia_diamante', refMes, new Set(recordsMes.map(r => r.get('date').split('T')[0])).size >= 15, new Set(recordsMes.map(r => r.get('date').split('T')[0])).size / 15);

  const semanais: Medal[] = [
    { id: "s1", categoria: "semanal", titulo: "Chama acesa", descricao: "Estudou 5 dias ou mais na semana", tier: "rubi", icon: "flame", ...s1, ganhadores: [] },
    { id: "s2", categoria: "semanal", titulo: "Relógio firme", descricao: "Estudou por pelo menos 12 horas na semana", tier: "ouro", icon: "clock", ...s2, ganhadores: [] },
    { id: "s3", categoria: "semanal", titulo: "Mira certeira", descricao: "Resolveu 100 questões na semana", tier: "safira", icon: "target", ...s3, ganhadores: [] },
    { id: "s4", categoria: "semanal", titulo: "Simulado da semana", descricao: "Concluiu pelo menos 1 simulado", tier: "prata", icon: "book", ...s4, ganhadores: [] }
  ];

  const mensais: Medal[] = [
    { id: "m1", categoria: "mensal", titulo: "Constância de diamante", descricao: "Estudou 15 dias ou mais no mês", tier: "diamante", icon: "calendar", ...m1, ganhadores: [] },
    { id: "m2", categoria: "mensal", titulo: "Maratonista", descricao: "Acumulou 48 horas no mês", tier: "ouro", icon: "trophy", ...m2, ganhadores: [] }
  ];

  return { semanais, mensais };
}