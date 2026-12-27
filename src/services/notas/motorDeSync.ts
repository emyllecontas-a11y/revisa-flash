// Sincronização de uma tabela de notas, sem sobrescrever texto. Sem banco nem rede aqui.
import type { Sincronizavel } from './tipos';

export interface Local {
  listar(userId: string): Promise<Sincronizavel[]>;
  /** Altera de forma atômica. fn devolve null para não gravar. */
  alterar(id: string, fn: (atual: Sincronizavel | null) => Sincronizavel | null): Promise<void>;
}

export interface Remoto {
  inserir(linha: object): Promise<{ linha?: Sincronizavel; duplicada?: boolean }>;
  /** Só atualiza se o servidor ainda estiver na versão "base". Devolve null se não estiver. */
  atualizar(id: string, base: string, linha: object): Promise<Sincronizavel | null>;
  buscar(id: string): Promise<Sincronizavel | null>;
  listarDesde(userId: string, desde: string | null, inicio: number, limite: number): Promise<Sincronizavel[]>;
}

export interface Cursor {
  ler(): string | null;
  gravar(valor: string): void;
}

const PAGINA = 1000;
const FOLGA_MS = 2 * 60 * 1000;
const IGNORAR = ['server_updated_at', 'updated_at', 'created_at', 'pendente', 'rev_local', 'conflito_de'];

function paraServidor({ pendente, rev_local, server_updated_at, ...linha }: Sincronizavel) {
  return linha;
}

function mesmoConteudo(a: Sincronizavel, b: Sincronizavel): boolean {
  // o Postgres (jsonb) pode devolver as chaves em outra ordem
  const estavel = (v: any): string =>
    Array.isArray(v) ? `[${v.map(estavel)}]`
    : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${k}:${estavel(v[k])}`)}}`
    : JSON.stringify(v ?? null);
  return Object.keys(paraServidor(a))
    .filter((k) => !IGNORAR.includes(k))
    .every((k) => estavel(a[k]) === estavel(b[k]));
}

const doRemoto = (r: Sincronizavel, rev = 0): Sincronizavel => ({ ...r, pendente: false, rev_local: rev });

export async function sincronizarTabela(opcoes: {
  userId: string;
  local: Local;
  remoto: Remoto;
  cursor: Cursor;
  /** true nas anotações: o texto local vira um bloco novo em vez de se perder. */
  guardarCopia: boolean;
  novoId?: () => string;
}): Promise<void> {
  const { userId, local, remoto, cursor, guardarCopia, novoId = () => crypto.randomUUID() } = opcoes;

  for (const enviado of (await local.listar(userId)).filter((d) => d.pendente)) {
    const linha = paraServidor(enviado);
    let base = enviado.server_updated_at;
    let salvo: Sincronizavel | null = null;

    if (!base) {
      const r = await remoto.inserir(linha);
      if (r.linha) salvo = r.linha;
      // chave repetida = a resposta de um envio anterior se perdeu
      else base = (await remoto.buscar(enviado.id))?.server_updated_at ?? null;
    }
    if (!salvo && base) salvo = await remoto.atualizar(enviado.id, base, linha);

    if (!salvo) {
      const noServidor = await remoto.buscar(enviado.id);
      if (!noServidor) throw new Error('nota não encontrada no servidor');
      let atual = enviado;
      await local.alterar(enviado.id, (d) => ((atual = d ?? enviado), null));
      if (guardarCopia && !atual.is_deleted && !mesmoConteudo(atual, noServidor)) {
        const copia = {
          ...atual, id: novoId(), conflito_de: enviado.id,
          server_updated_at: null, pendente: true, rev_local: 1,
        };
        await local.alterar(copia.id, () => copia);
      }
      await local.alterar(enviado.id, (d) => doRemoto(noServidor, d?.rev_local ?? 0));
      continue;
    }

    const versao = salvo.server_updated_at;
    await local.alterar(enviado.id, (d) =>
      d ? { ...d, server_updated_at: versao, pendente: d.rev_local !== enviado.rev_local } : null,
    );
  }

  const tenhoDados = (await local.listar(userId)).some((d) => d.server_updated_at);
  const anterior = tenhoDados ? cursor.ler() : null;
  const desde = anterior ? new Date(Date.parse(anterior) - FOLGA_MS).toISOString() : null;
  let maior = anterior;
  for (let inicio = 0; ; inicio += PAGINA) {
    const linhas = await remoto.listarDesde(userId, desde, inicio, PAGINA);
    for (const r of linhas) {
      await local.alterar(r.id, (d) =>
        d && (d.pendente || d.server_updated_at === r.server_updated_at) ? null : doRemoto(r, d?.rev_local ?? 0),
      );
      if (!maior || Date.parse(r.server_updated_at!) > Date.parse(maior)) maior = r.server_updated_at;
    }
    if (linhas.length < PAGINA) break;
  }
  if (maior) cursor.gravar(maior);
}
