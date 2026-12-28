export function normalizarTitulo(titulo: string): string {
  return titulo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface LigacaoNota {
  notaId: string;
  titulo: string;
  tipo: 'wikilink' | 'mencao';
}

export interface VizinhancaNota {
  saida: LigacaoNota[];
  entrada: { notaId: string; titulo: string; tipo: 'wikilink' | 'mencao' }[];
  quebradas: string[];
}

export function extrairTituloNota(texto: string, notaId: string): string {
  const linha = texto.split('\n')[0]?.trim();
  if (linha) {
    const limpo = linha.replace(/^#+\s*/, '').trim();
    if (limpo.length > 0) return limpo.length > 50 ? limpo.substring(0, 47) + '...' : limpo;
  }
  return `Nota ${notaId.substring(0, 6)}`;
}

export function derivarConexoes(notaAtual: { id: string; texto: string }, todasNotas: { id: string; texto: string }[]): VizinhancaNota {
  const mapaTituloParaId = new Map<string, { id: string; titulo: string }>();
  for (const n of todasNotas) {
    const t = extrairTituloNota(n.texto, n.id);
    mapaTituloParaId.set(normalizarTitulo(t), { id: n.id, titulo: t });
  }

  const saidaMap = new Map<string, LigacaoNota>();
  const quebradasSet = new Set<string>();

  // 1. Wikilinks [[Título]]
  const wikilinkRegex = /\[\[([^\]]+)\]\]/g;
  let match;
  while ((match = wikilinkRegex.exec(notaAtual.texto)) !== null) {
    const alvoTituloBruto = match[1].trim();
    const norm = normalizarTitulo(alvoTituloBruto);
    const destino = mapaTituloParaId.get(norm);
    if (destino && destino.id !== notaAtual.id) {
      saidaMap.set(destino.id, { notaId: destino.id, titulo: destino.titulo, tipo: 'wikilink' });
    } else if (!destino && alvoTituloBruto.length > 0) {
      quebradasSet.add(alvoTituloBruto);
    }
  }

  // 2. Menções explícitas ao título de outra nota (evitando recursão em cálculo de entrada)
  const textoNorm = normalizarTitulo(notaAtual.texto);
  for (const [norm, destino] of mapaTituloParaId.entries()) {
    if (destino.id === notaAtual.id) continue;
    if (norm.length >= 4 && textoNorm.includes(norm)) {
      if (!saidaMap.has(destino.id)) {
        saidaMap.set(destino.id, { notaId: destino.id, titulo: destino.titulo, tipo: 'mencao' });
      }
    }
  }

  const saida = Array.from(saidaMap.values());

  // Backlinks (entrada): quais notas apontam para a nota atual
  const entradaMap = new Map<string, { notaId: string; titulo: string; tipo: 'wikilink' | 'mencao' }>();
  for (const n of todasNotas) {
    if (n.id === notaAtual.id) continue;
    // Cálculo direto e seguro de saída da nota n sem recursão infinita
    const nTextoNorm = normalizarTitulo(n.texto);
    const nWikilinkRegex = /\[\[([^\]]+)\]\]/g;
    let matchN;
    let aponta = false;
    let tipoAponta: 'wikilink' | 'mencao' = 'mencao';

    while ((matchN = nWikilinkRegex.exec(n.texto)) !== null) {
      const alvo = normalizarTitulo(matchN[1].trim());
      const meuTituloNorm = normalizarTitulo(extrairTituloNota(notaAtual.texto, notaAtual.id));
      if (alvo === meuTituloNorm) {
        aponta = true;
        tipoAponta = 'wikilink';
        break;
      }
    }

    if (!aponta) {
      const meuTituloNorm = normalizarTitulo(extrairTituloNota(notaAtual.texto, notaAtual.id));
      if (meuTituloNorm.length >= 4 && nTextoNorm.includes(meuTituloNorm)) {
        aponta = true;
        tipoAponta = 'mencao';
      }
    }

    if (aponta) {
      entradaMap.set(n.id, { notaId: n.id, titulo: extrairTituloNota(n.texto, n.id), tipo: tipoAponta });
    }
  }

  return {
    saida,
    entrada: Array.from(entradaMap.values()),
    quebradas: Array.from(quebradasSet),
  };
}

function similaridadeJaccard(a: string, b: string): number {
  const palavrasA = new Set(normalizarTitulo(a).split(' ').filter(Boolean));
  const palavrasB = new Set(normalizarTitulo(b).split(' ').filter(Boolean));
  if (palavrasA.size === 0 || palavrasB.size === 0) return 0;

  let intersecao = 0;
  for (const p of palavrasA) {
    if (palavrasB.has(p)) intersecao++;
  }
  const uniao = palavrasA.size + palavrasB.size - intersecao;
  return uniao === 0 ? 0 : intersecao / uniao;
}

export interface PossivelDuplicata {
  notaId: string;
  titulo: string;
  status: 'identica' | 'provavel';
  similaridade: number;
}

export function detectarDuplicatas(notaAtual: { id: string; texto: string }, todasNotas: { id: string; texto: string }[]): PossivelDuplicata[] {
  const duplicatas: PossivelDuplicata[] = [];
  const textoAtualNorm = normalizarTitulo(notaAtual.texto);
  if (textoAtualNorm.length < 10) return [];

  for (const n of todasNotas) {
    if (n.id === notaAtual.id) continue;
    const textoNorm = normalizarTitulo(n.texto);
    if (textoNorm.length < 10) continue;

    if (textoNorm === textoAtualNorm) {
      duplicatas.push({
        notaId: n.id,
        titulo: extrairTituloNota(n.texto, n.id),
        status: 'identica',
        similaridade: 1.0,
      });
      continue;
    }

    const sim = similaridadeJaccard(notaAtual.texto, n.texto);
    if (sim >= 0.5) { // Limiar ajustado para teste realista de similaridade parcial
      duplicatas.push({
        notaId: n.id,
        titulo: extrairTituloNota(n.texto, n.id),
        status: 'provavel',
        similaridade: sim,
      });
    }
  }

  return duplicatas.sort((a, b) => b.similaridade - a.similaridade);
}
