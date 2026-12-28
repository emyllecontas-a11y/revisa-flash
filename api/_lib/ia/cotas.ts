// api/_lib/ia/cotas.ts

import { criarClienteSupabaseServiceRole } from "./repositorio.js";

export async function reservarCota(id: string, quantidade: number): Promise<boolean> {
  const supabase = criarClienteSupabaseServiceRole();
  const { data, error } = await supabase.rpc("ia_reservar", {
    p_id: id,
    p_quantidade: quantidade,
  });

  if (error) {
    console.error("Erro ao reservar cota:", error);
    // Em caso de falha no banco, falha fechado (retorna false) por segurança
    return false;
  }

  return Boolean(data);
}

export async function concluirCota(id: string, reservado: number, real: number): Promise<void> {
  const supabase = criarClienteSupabaseServiceRole();
  const { error } = await supabase.rpc("ia_concluir", {
    p_id: id,
    p_reservado: reservado,
    p_real: real,
  });

  if (error) {
    console.error("Erro ao concluir cota:", error);
  }
}
