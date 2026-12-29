// Guarda o caderno no Supabase, com uma cópia no aparelho para abrir sem internet.
import { getSupabaseWithToken } from '@/lib/supabaseClient';

export interface CadernoSalvo {
  conteudo: string;
  assinatura: string;
  /** Anotações que já entraram. Nulo em cadernos antigos. */
  incluidas: Record<string, string> | null;
  atualizadoEm: string;
  /** Falso quando só existe no aparelho. */
  naNuvem: boolean;
}

export interface AlvoDoCaderno {
  userId: string;
  tipo: 'disciplina' | 'topico' | 'subtopico';
  assuntoId: string;
}

const TABELA = 'study_note_cadernos';
const idDe = (a: AlvoDoCaderno) => `${a.userId}|${a.tipo}|${a.assuntoId}`;
const chave = (a: AlvoDoCaderno) => `revisaflash_caderno_${idDe(a)}`;

export function lerLocal(a: AlvoDoCaderno): CadernoSalvo | null {
  try {
    return JSON.parse(localStorage.getItem(chave(a)) ?? 'null');
  } catch {
    return null;
  }
}

export function gravarLocal(a: AlvoDoCaderno, c: CadernoSalvo) {
  try {
    localStorage.setItem(chave(a), JSON.stringify(c));
  } catch {
    // armazenamento cheio: segue só com a nuvem
  }
}

export async function salvarCaderno(a: AlvoDoCaderno, caderno: CadernoSalvo): Promise<CadernoSalvo> {
  gravarLocal(a, { ...caderno, naNuvem: false });
  try {
    const client: any = await getSupabaseWithToken();
    const { error } = await client.from(TABELA).upsert(
      {
        id: idDe(a),
        user_id: a.userId,
        tipo: a.tipo,
        assunto_id: a.assuntoId,
        conteudo: caderno.conteudo,
        assinatura: caderno.assinatura,
        updated_at: caderno.atualizadoEm,
        incluidas: caderno.incluidas,
      },
      { onConflict: 'id' },
    );
    if (error) throw error;
  } catch {
    return { ...caderno, naNuvem: false };
  }
  const salvo = { ...caderno, naNuvem: true };
  // Se ela já escreveu mais enquanto enviava, não volta a cópia antiga
  if (lerLocal(a)?.atualizadoEm === caderno.atualizadoEm) gravarLocal(a, salvo);
  return salvo;
}

/** "falhou" quando não deu para olhar a nuvem: assim uma folha em branco não a substitui. */
export async function carregarCaderno(a: AlvoDoCaderno): Promise<CadernoSalvo | null | 'falhou'> {
  const local = lerLocal(a);
  try {
    const client: any = await getSupabaseWithToken();
    const { data, error } = await client
      .from(TABELA)
      .select('conteudo, assinatura, incluidas, updated_at')
      .eq('id', idDe(a))
      .eq('user_id', a.userId)
      .maybeSingle();
    if (error) throw error;
    const remoto: CadernoSalvo | null = data
      ? { conteudo: data.conteudo, assinatura: data.assinatura, incluidas: data.incluidas ?? null, atualizadoEm: data.updated_at, naNuvem: true }
      : null;
    // Feito neste aparelho e ainda não enviado: envia agora
    if (local && !local.naNuvem && (!remoto || Date.parse(local.atualizadoEm) > Date.parse(remoto.atualizadoEm))) {
      return salvarCaderno(a, local);
    }
    if (remoto) gravarLocal(a, remoto);
    return remoto ?? local;
  } catch {
    return local ?? 'falhou';
  }
}
