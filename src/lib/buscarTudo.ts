// O Supabase devolve no máximo 1.000 linhas por consulta: aqui buscamos página por página.
const PAGINA = 1000;

/**
 * `montar` cria a consulta de novo a cada página. A ordem por `id` impede que uma linha
 * seja repetida ou pulada entre as páginas. Se uma página falhar, devolve o erro e nada de dados.
 */
export async function buscarTudo(montar: () => any): Promise<{ data: any[] | null; error: any }> {
  const data: any[] = [];
  for (;;) {
    const { data: lote, error } = await montar()
      .order('id', { ascending: true })
      .range(data.length, data.length + PAGINA - 1);
    if (error) return { data: null, error };
    data.push(...(lote ?? []));
    if (!lote || lote.length < PAGINA) return { data, error: null };
  }
}
