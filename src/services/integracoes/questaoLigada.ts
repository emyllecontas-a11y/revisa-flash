// Abre uma questão ligada a uma anotação. Só lê: simulados, listas e Banco.
import { questaoDeSimulado } from "@/lib/integracoes/questoesDaNota";
import { buscarQuestaoLocal, type QuestaoCompleta } from "@/services/questaoLocalService";
import { buscarQuestaoSimulado } from "@/services/simuladoService";

export async function buscarQuestaoLigada(id: string): Promise<QuestaoCompleta | null> {
  // Simulado primeiro: é só local, e a outra busca pode consultar o servidor
  const simulado = await buscarQuestaoSimulado(id);
  if (simulado.success && simulado.data) return questaoDeSimulado(simulado.data);
  return buscarQuestaoLocal(id);
}
