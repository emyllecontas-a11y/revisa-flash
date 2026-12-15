// src/components/study-plan/LimparHorasAutomaticas.tsx
// Aviso + botão para apagar as horas "de mentira" que o "Feita" do plano criava antes.
// - Só aparece se ainda existir algum registro automático do plano (depois da limpeza some sozinho).
// - Mostra quantos registros e quantas horas serão removidos e pede confirmação.
// - É um soft delete (isDeleted=true): não apaga de verdade do banco.
// - Não mexe em horas do cronômetro nem em registros manuais.

import { useCallback, useEffect, useState } from "react";
import { Eraser } from "lucide-react";
import { studyPlanService } from "@/services/studyPlanService";
import { useConfirm } from "@/components/ConfirmDialog";
import { useToast } from "@/hooks/useToast";

function formatarMinutos(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${m} min`;
}

export function LimparHorasAutomaticas({ userId }: { userId: string }) {
  const confirm = useConfirm();
  const toast = useToast();
  const [info, setInfo] = useState<{ quantidade: number; minutos: number }>({ quantidade: 0, minutos: 0 });
  const [limpando, setLimpando] = useState(false);

  const carregar = useCallback(async () => {
    if (!userId) return;
    try {
      setInfo(await studyPlanService.contarRegistrosAutomaticosDoPlano(userId));
    } catch (err) {
      console.error("[LimparHorasAutomaticas] Falha ao contar registros automáticos:", err);
    }
  }, [userId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  if (info.quantidade === 0) return null;

  const handleLimpar = async () => {
    // Conta de novo na hora, para mostrar o número mais atual na confirmação
    const atual = await studyPlanService.contarRegistrosAutomaticosDoPlano(userId);
    if (atual.quantidade === 0) {
      setInfo(atual);
      return;
    }
    const ok = await confirm({
      title: "Limpar horas automáticas do plano?",
      description: (
        <>
          Vou remover <strong>{atual.quantidade}</strong> registro(s), somando{" "}
          <strong>{formatarMinutos(atual.minutos)}</strong>, que foram criados automaticamente ao
          marcar atividades como "Feita". Suas horas do cronômetro e os registros manuais{" "}
          <strong>não</strong> são tocados.
        </>
      ),
      confirmText: "Limpar horas automáticas",
      cancelText: "Cancelar",
      destructive: true,
    });
    if (!ok) return;

    setLimpando(true);
    try {
      const r = await studyPlanService.limparRegistrosAutomaticosDoPlano(userId);
      toast.success("Horas automáticas removidas", {
        description: `${r.quantidade} registro(s) (${formatarMinutos(r.minutos)}) saíram da soma de horas.`,
      });
      await carregar();
    } catch (err) {
      console.error("[LimparHorasAutomaticas] Falha na limpeza:", err);
      toast.error("Não consegui limpar as horas automáticas", {
        description: "Nada foi perdido. Tente de novo em instantes.",
      });
    } finally {
      setLimpando(false);
    }
  };

  return (
    <div className="rf-card mb-4 p-3 flex flex-col sm:flex-row sm:items-center gap-3 border border-amber-500/40">
      <div className="flex-1 text-sm">
        <p className="font-medium">Horas duplicadas encontradas</p>
        <p className="text-muted-foreground">
          {info.quantidade} registro(s) automáticos do plano ({formatarMinutos(info.minutos)}) ainda
          estão somando nas suas horas. Agora as horas vêm só do cronômetro, então dá para limpar.
        </p>
      </div>
      <button
        type="button"
        onClick={handleLimpar}
        disabled={limpando}
        className="flex items-center justify-center gap-2 px-3 py-2 rounded-md text-sm font-medium bg-amber-500/15 hover:bg-amber-500/25 text-foreground disabled:opacity-60"
      >
        <Eraser className="h-4 w-4" />
        {limpando ? "Limpando..." : "Limpar horas automáticas"}
      </button>
    </div>
  );
}
