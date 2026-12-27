// Regras para reagendar as revisões D1–D5 a partir do dia em que a revisão foi REALMENTE concluída.
// Funções puras: não acessam banco.

export const DIAS_POR_NIVEL = [1, 7, 15, 30, 60];

export interface RevisaoBase {
  id: string;
  review_level?: number;
  nextReviewDate?: string | null;
  completedAt?: string | null;
}

export interface PlanoConclusao {
  reagendar: { id: string; nextReviewDate: string }[];
  /** Cópias pendentes repetidas do mesmo nível. */
  remover: string[];
  criar: { nivel: number; nextReviewDate: string } | null;
  /** true quando os 5 níveis foram concluídos. */
  dominado: boolean;
  /** Próxima revisão depois desta (para avisar na tela). */
  proxima: { nivel: number; nextReviewDate: string } | null;
}

function somarDiasLocal(base: Date, dias: number): string {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + dias).toISOString();
}

export function planejarConclusao(
  todas: RevisaoBase[],
  concluidaId: string,
  hoje: Date = new Date(),
): PlanoConclusao {
  const alvo = todas.find((r) => r.id === concluidaId);
  const nivel = alvo?.review_level || 1;
  const nivelDe = (r: RevisaoBase) => r.review_level || 1;
  const outras = todas.filter((r) => r.id !== concluidaId);

  const concluidos = new Set(outras.filter((r) => r.completedAt).map(nivelDe));
  concluidos.add(nivel);

  const reagendar: PlanoConclusao['reagendar'] = [];
  const remover: string[] = [];
  const mantidos = new Set<number>();

  const pendentes = outras
    .filter((r) => !r.completedAt)
    .sort((a, b) => String(a.nextReviewDate ?? '').localeCompare(String(b.nextReviewDate ?? '')));

  for (const r of pendentes) {
    const n = nivelDe(r);
    if (concluidos.has(n) || mantidos.has(n)) {
      remover.push(r.id);
      continue;
    }
    mantidos.add(n);
    if (n > nivel) {
      // Mantém o mesmo espaçamento entre os níveis, contando de hoje.
      const dias = DIAS_POR_NIVEL[n - 1] - DIAS_POR_NIVEL[nivel - 1];
      reagendar.push({ id: r.id, nextReviewDate: somarDiasLocal(hoje, dias) });
    }
  }

  let criar: PlanoConclusao['criar'] = null;
  if (nivel < 5 && !mantidos.has(nivel + 1) && !concluidos.has(nivel + 1)) {
    criar = { nivel: nivel + 1, nextReviewDate: somarDiasLocal(hoje, DIAS_POR_NIVEL[nivel]) };
  }

  const futuras = reagendar
    .map((r) => ({ nivel: nivelDe(todas.find((t) => t.id === r.id)!), nextReviewDate: r.nextReviewDate }))
    .concat(criar ? [criar] : [])
    .sort((a, b) => a.nivel - b.nivel);

  return { reagendar, remover, criar, dominado: concluidos.size >= 5, proxima: futuras[0] ?? null };
}

/** Uma revisão pendente por item e nível (esconde cópias repetidas já gravadas). */
export function semRepetidas<T extends RevisaoBase>(lista: T[], chave: (r: T) => string): T[] {
  const vistas = new Map<string, T>();
  for (const r of lista) {
    if (r.completedAt || !r.nextReviewDate) continue;
    const k = `${chave(r)}|${r.review_level || 1}`;
    const atual = vistas.get(k);
    if (!atual || r.nextReviewDate < atual.nextReviewDate!) vistas.set(k, r);
  }
  return [...vistas.values()];
}

/** Atrasadas: só o menor nível pendente de cada item, para não acumular D1, D2, D3 do mesmo assunto. */
export function atrasadasPorItem<T extends RevisaoBase>(
  lista: T[],
  chave: (r: T) => string,
  hoje: Date = new Date(),
): T[] {
  const menor = new Map<string, T>();
  for (const r of semRepetidas(lista, chave)) {
    const atual = menor.get(chave(r));
    if (!atual || (r.review_level || 1) < (atual.review_level || 1)) menor.set(chave(r), r);
  }
  const inicioHoje = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()).getTime();
  return [...menor.values()]
    .filter((r) => new Date(r.nextReviewDate!).getTime() < inicioHoje)
    .sort((a, b) => a.nextReviewDate!.localeCompare(b.nextReviewDate!));
}
