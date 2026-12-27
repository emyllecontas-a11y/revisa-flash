// Desfazer conclusão de revisão e "Feita": guarda o antes/depois neste aparelho.
import { getDb } from '@/lib/db';
import { enviar } from './revisaoService';

export type Alvo = {
  tabela: 'revisoes' | 'topics' | 'revisoes_subtopico' | 'subtopicos';
  selector: Record<string, string>;
};
type Linha = Record<string, any>;
type Mudanca = { tabela: Alvo['tabela']; id: string; antes: Linha | null; depois: Linha | null };
export type Registro = { chave: string; titulo: string; quando: string; mudancas: Mudanca[] };

const CHAVE = 'rf_desfazer';
const CAMPOS = ['completedAt', 'nextReviewDate', 'review_level', 'status', 'isDeleted'];
const igual = (a: Linha, b: Linha) => CAMPOS.every((c) => (a[c] ?? null) === (b[c] ?? null));

export function listarRegistros(): Registro[] {
  try {
    return JSON.parse(localStorage.getItem(CHAVE) ?? '[]');
  } catch {
    return [];
  }
}
function salvar(lista: Registro[]) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(lista.slice(-60)));
  } catch {
    // sem espaço: apenas não será possível desfazer
  }
}

async function fotografar(alvos: Alvo[]) {
  const db: any = await getDb();
  const foto = new Map<string, { tabela: Alvo['tabela']; linha: Linha }>();
  for (const { tabela, selector } of alvos) {
    for (const d of await db[tabela].find({ selector }).exec()) {
      const linha = d.toJSON();
      foto.set(`${tabela}:${linha.id}`, { tabela, linha });
    }
  }
  return foto;
}

/** Executa a ação e anota o que mudou. Uma falha ao anotar nunca impede a ação. */
export async function comDesfazer<T>(chave: string, titulo: string, alvos: Alvo[], acao: () => Promise<T>): Promise<T> {
  const antes = await fotografar(alvos).catch(() => null);
  const resultado = await acao();
  if (!antes) return resultado;
  try {
    const depois = await fotografar(alvos);
    const mudancas: Mudanca[] = [];
    for (const k of new Set([...antes.keys(), ...depois.keys()])) {
      const a = antes.get(k);
      const d = depois.get(k);
      if (a && d && igual(a.linha, d.linha)) continue;
      const item = (a ?? d)!;
      mudancas.push({ tabela: item.tabela, id: item.linha.id, antes: a?.linha ?? null, depois: d?.linha ?? null });
    }
    if (mudancas.length > 0) {
      const lista = listarRegistros();
      const anterior = lista.find((r) => r.chave === chave);
      salvar([
        ...lista.filter((r) => r.chave !== chave),
        { chave, titulo, quando: new Date().toISOString(), mudancas: [...(anterior?.mudancas ?? []), ...mudancas] },
      ]);
    }
  } catch (e) {
    console.warn('[desfazer] Não foi possível anotar a mudança:', e);
  }
  return resultado;
}

/** 'mudou' = houve alterações depois (ex.: a revisão criada já foi concluída); nada é desfeito. */
export async function desfazer(chave: string): Promise<'ok' | 'nada' | 'mudou'> {
  const registro = listarRegistros().find((r) => r.chave === chave);
  if (!registro) return 'nada';
  const db: any = await getDb();
  const buscar = async (m: Mudanca) => (await db[m.tabela].find({ selector: { id: m.id } }).exec())[0] ?? null;

  for (const m of registro.mudancas) {
    const atual = await buscar(m);
    const esperado = m.depois;
    if (esperado ? !atual || !igual(atual.toJSON(), esperado) : !!atual) return 'mudou';
  }

  const agora = new Date().toISOString();
  const operacoes: Parameters<typeof enviar>[0] = [];
  for (const m of [...registro.mudancas].reverse()) {
    const atual = await buscar(m);
    const { tabela, id, antes } = m;
    if (!antes) {
      if (tabela === 'revisoes') {
        await atual?.remove();
        operacoes.push({ tipo: 'delete', tabela, dados: { id } });
      } else {
        await atual?.patch({ isDeleted: true, updated_at: agora });
        operacoes.push({ tipo: 'update', tabela, dados: { id, isDeleted: true, updated_at: agora } });
      }
    } else if (!atual) {
      const linha = { ...antes, updated_at: agora };
      await db[tabela].upsert(linha);
      operacoes.push({ tipo: 'create', tabela, dados: linha });
    } else {
      const mudanca: Linha = { updated_at: agora };
      for (const c of [...CAMPOS, 'lastStudyDate']) {
        if (c in antes || c in atual.toJSON()) mudanca[c] = antes[c] ?? (c === 'isDeleted' ? false : null);
      }
      await atual.patch(mudanca);
      operacoes.push({ tipo: 'update', tabela, dados: { id, ...mudanca } });
    }
  }
  await enviar(operacoes);
  salvar(listarRegistros().filter((r) => r.chave !== chave));
  return 'ok';
}
