// src/hooks/useAtividadeGlobal.ts
// Junta tudo o que foi estudado no app inteiro (só LÊ, não grava nada):
//  - study_records: cronômetro, pomodoro, registro manual e simulados
//  - banco_tentativas: questões respondidas no Banco de Questões e nos cadernos
//  - resultados_lista: listas finalizadas
// Simulados NÃO são lidos à parte porque já geram um study_record (senão contaria em dobro).

import { useCallback, useEffect, useMemo, useState } from "react";
import { getDb } from "@/lib/db";
import { useStudy } from "@/contexts/StudyContext";
import { localDateStr, parseLocalDate } from "@/utils/date";

export interface QuestoesDoDia {
  total: number;
  acertos: number;
}

const COLECOES = ["banco_tentativas", "resultados_lista"] as const;

export function useAtividadeGlobal() {
  const { records, userId } = useStudy();
  const [doApp, setDoApp] = useState<Record<string, QuestoesDoDia>>({});

  const carregar = useCallback(async () => {
    if (!userId) return;
    try {
      const db = await getDb();
      const mapa: Record<string, QuestoesDoDia> = {};
      const somar = (criadoEm: string | undefined, total: number, acertos: number) => {
        if (!criadoEm || total <= 0) return;
        const dia = localDateStr(new Date(criadoEm));
        const atual = mapa[dia] ?? { total: 0, acertos: 0 };
        mapa[dia] = { total: atual.total + total, acertos: atual.acertos + acertos };
      };

      const tentativas = await db.banco_tentativas.find({ selector: { user_id: userId } }).exec();
      for (const doc of tentativas) {
        const t = doc.toJSON() as any;
        if (t.isdeleted || (t.resposta == null && t.acertou == null)) continue;
        somar(t.created_at, 1, t.acertou ? 1 : 0);
      }

      const listas = await db.resultados_lista.find({ selector: { user_id: userId } }).exec();
      for (const doc of listas) {
        const r = doc.toJSON() as any;
        if (r.isdeleted) continue;
        somar(r.created_at, (r.acertos || 0) + (r.erros || 0), r.acertos || 0);
      }

      setDoApp(mapa);
    } catch (e) {
      console.warn("[useAtividadeGlobal] Falha ao somar as questões:", e);
    }
  }, [userId]);

  useEffect(() => {
    let cancelado = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const subs: { unsubscribe: () => void }[] = [];

    carregar();
    (async () => {
      const db = await getDb();
      if (cancelado) return;
      for (const nome of COLECOES) {
        const col = db.collections?.[nome];
        if (!col) continue;
        subs.push(col.$.subscribe(() => {
          if (timeoutId) clearTimeout(timeoutId);
          timeoutId = setTimeout(carregar, 500);
        }));
      }
    })();

    return () => {
      cancelado = true;
      if (timeoutId) clearTimeout(timeoutId);
      subs.forEach((s) => s.unsubscribe());
    };
  }, [carregar]);

  /** Dias com qualquer atividade (registro OU questões). */
  const diasAtivos = useMemo(
    () => new Set([...records.map((r) => r.date), ...Object.keys(doApp)]),
    [records, doApp],
  );

  /** Dias seguidos. Se hoje ainda não teve estudo, a sequência de ontem continua valendo. */
  const sequencia = useMemo(() => {
    const dia = parseLocalDate(localDateStr());
    if (!diasAtivos.has(localDateStr(dia))) dia.setDate(dia.getDate() - 1);
    let total = 0;
    while (diasAtivos.has(localDateStr(dia))) {
      total++;
      dia.setDate(dia.getDate() - 1);
    }
    return total;
  }, [diasAtivos]);

  /** Totais do mês (month: 0 = janeiro). */
  const resumoDoMes = useCallback(
    (year: number, month: number) => {
      const prefixo = `${year}-${String(month + 1).padStart(2, "0")}`;
      const doMes = records.filter((r) => r.date.startsWith(prefixo));
      let questoes = doMes.reduce((s, r) => s + (r.questionsCount || 0), 0);
      let acertos = doMes.reduce((s, r) => s + (r.correctCount || 0), 0);
      for (const [dia, q] of Object.entries(doApp)) {
        if (!dia.startsWith(prefixo)) continue;
        questoes += q.total;
        acertos += q.acertos;
      }
      const minutos = doMes.reduce((s, r) => s + r.duration, 0);
      return {
        dias: [...diasAtivos].filter((d) => d.startsWith(prefixo)).length,
        horas: Math.round((minutos / 60) * 10) / 10,
        questoes,
        taxaAcerto: questoes > 0 ? Math.round((acertos / questoes) * 100) : 0,
      };
    },
    [records, doApp, diasAtivos],
  );

  return { questoesDoApp: doApp, diasAtivos, sequencia, resumoDoMes };
}
