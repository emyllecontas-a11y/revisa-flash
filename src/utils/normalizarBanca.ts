// src/utils/normalizarBanca.ts
//
// A mesma banca chega com nomes diferentes (TEC, Gran, PDF): "Quadrix",
// "Instituto Quadrix"... Como o filtro do banco compara o texto exato, aqui todas
// viram um nome só antes de salvar. Banca fora da lista fica como veio.

/** [nome que vai para o banco, outras formas de escrever] */
const BANCAS: [string, string[]][] = [
  ['QUADRIX', ['Instituto Quadrix']],
  ['FGV', ['Fundação Getulio Vargas']],
  ['FCC', ['Fundação Carlos Chagas']],
  ['CEBRASPE (CESPE)', ['CEBRASPE', 'CESPE', 'CESPE/CEBRASPE', 'CEBRASPE/CESPE']],
  ['VUNESP', ['Fundação VUNESP']],
  ['CESGRANRIO', ['Fundação Cesgranrio']],
  ['Instituto AOCP', ['AOCP']],
  ['Instituto Consulplan', ['CONSULPLAN']],
  ['IBFC', ['Instituto Brasileiro de Formação e Capacitação']],
  ['IADES', ['Instituto IADES']],
  ['IDECAN', ['Instituto IDECAN']],
];

/** Ignora maiúsculas, acentos, espaços e pontuação. */
const chave = (s: string) =>
  s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

const APELIDOS = new Map<string, string>(
  BANCAS.flatMap(([nome, outras]) => [nome, ...outras].map((n) => [chave(n), nome] as [string, string])),
);

export function normalizarBanca(banca: string | null | undefined): string {
  const limpa = (banca ?? '').replace(/\s+/g, ' ').trim();
  if (!limpa) return 'Não identificada';
  // "Instituto Quadrix - Quadrix" ou "Fundação Getúlio Vargas (FGV)"
  const sigla = limpa.match(/\(([^()]+)\)$/)?.[1];
  const partes = [limpa, limpa.split(/\s+[-–]\s+/).pop()!, sigla, limpa.replace(/\s*\([^()]*\)$/, '')];
  for (const parte of partes) {
    const nome = parte && APELIDOS.get(chave(parte));
    if (nome) return nome;
  }
  return limpa;
}
