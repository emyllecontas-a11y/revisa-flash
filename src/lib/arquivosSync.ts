// src/lib/arquivosSync.ts
// Aplica no aparelho os registros de arquivos vindos do servidor.
// Insere o que falta e atualiza o ENDEREÇO quando ele muda no servidor
// (ex.: troca de projeto do Supabase). Nunca apaga e não mexe nos grifos.

type Linha = Record<string, any>;

export function enderecoMudou(remoto: Linha, local: Linha): boolean {
  return typeof remoto.url === 'string' && remoto.url !== '' && remoto.url !== local.url;
}

export async function aplicarArquivos(
  colecao: any,
  linhas: Linha[],
): Promise<{ novos: number; atualizados: number }> {
  let novos = 0;
  let atualizados = 0;
  for (const doc of linhas) {
    const existente = await colecao.findOne({ selector: { id: doc.id } }).exec();
    if (!existente) {
      await colecao.insert({ ...doc, updated_at: doc.updated_at || doc.created_at });
      novos++;
    } else if (enderecoMudou(doc, existente.toJSON())) {
      await existente.incrementalPatch({ url: doc.url });
      atualizados++;
    }
  }
  return { novos, atualizados };
}
