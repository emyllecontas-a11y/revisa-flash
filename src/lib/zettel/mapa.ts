// Monta o mapa das conexões. Funções puras: só leem, nunca gravam.
import type { Assunto } from '@/lib/notas/reconhecerAssuntos';
import { derivarConexoes, extrairTituloNota } from '@/lib/notas/zettelkasten';
import type { StudyNote } from '@/services/notas/tipos';
import { conceitosDaFicha, ligacoesVisiveis, type AnaliseSalva, type LinkSalvo } from './analise';
import { acharNoCatalogo } from './conceitos';

export const MAX_NOS = 60;
export const MAX_LINHAS = 150;

export interface NoMapa {
  id: string; // "f:<id>", "a:<tipo>:<id>" ou "c:<chave>"
  classe: 'ficha' | 'conceito';
  nome: string;
  resumo: string;
  rota: string;
  disciplinas: string[];
}

export interface LinhaMapa {
  a: string;
  b: string;
  tipo: string; // TipoRelacao, 'citacao' ou 'conceito'
  rotulo: string;
  sugestao: boolean;
}

export interface DadosDoMapa {
  notas: StudyNote[];
  dicionario: Assunto[];
  analises: AnaliseSalva[];
  links: LinkSalvo[];
  /** Hash do texto atual de cada ficha viva. */
  hashes: Map<string, string>;
}

export interface Filtros {
  disciplinaId: string;
  tipo: string;
  sugestoes: boolean;
}

export const SEM_FILTROS: Filtros = { disciplinaId: '', tipo: '', sugestoes: true };

export const TIPOS_DE_LINHA: [string, string][] = [
  ['citacao', 'Citação no texto'],
  ['conceito', 'Conceito ou assunto'],
  ['mesmo_conceito', 'Mesmo conceito'],
  ['complementa', 'Complementa'],
  ['exemplo_de', 'Exemplo de'],
  ['parte_de', 'Parte de'],
  ['causa_de', 'Causa'],
  ['contraste', 'Compare com'],
  ['possivel_contradicao', 'Possível contradição'],
  ['possivel_duplicata', 'Possível repetida'],
];

export const fichasDoMapa = (d: DadosDoMapa, userId: string) =>
  d.notas.filter((n) => n.user_id === userId && !n.is_deleted && !n.conflito_de && d.hashes.has(n.id));

export function montarMapa(dados: DadosDoMapa, userId: string, centro: string, filtros: Filtros = SEM_FILTROS) {
  const fichas = fichasDoMapa(dados, userId).sort((x, y) => x.id.localeCompare(y.id));
  const links = dados.links.filter((l) => l.user_id === userId);
  const analises = dados.analises.filter((a) => a.user_id === userId);
  const nos = new Map<string, NoMapa>();
  const doAssunto = new Map(dados.dicionario.map((a) => [`a:${a.tipo}:${a.id}`, a]));

  const noDeAssunto = (a: Assunto): string => {
    const id = `a:${a.tipo}:${a.id}`;
    nos.set(id, {
      id, classe: 'conceito', nome: a.nome, resumo: 'Assunto do catálogo',
      rota: `/cerebro/assunto/${a.tipo}/${a.id}`, disciplinas: [a.disciplinaId],
    });
    return id;
  };

  // Ligações de cada ficha com seus conceitos. Só disciplina em comum não liga.
  const porFicha = new Map<string, LinhaMapa[]>();
  for (const n of fichas) {
    const id = `f:${n.id}`;
    const disciplinas = new Set<string>();
    const linhas = new Map<string, LinhaMapa>();
    const ligar = (b: string, sugestao: boolean) => {
      const atual = linhas.get(b);
      if (!atual || (atual.sugestao && !sugestao)) linhas.set(b, { a: id, b, tipo: 'conceito', rotulo: 'Conceito', sugestao });
    };
    for (const v of n.vinculos) {
      const a = doAssunto.get(`a:${v.tipo}:${v.alvo_id}`);
      if (!a) continue;
      disciplinas.add(a.disciplinaId);
      if (a.tipo !== 'disciplina') ligar(noDeAssunto(a), v.sugestao);
    }
    for (const c of conceitosDaFicha(n.id, analises, links, dados.hashes)) {
      const a = acharNoCatalogo(c.chave, dados.dicionario);
      if (a) {
        if (a.tipo !== 'disciplina') ligar(noDeAssunto(a), true);
        continue;
      }
      const b = `c:${c.chave}`;
      if (!nos.has(b)) {
        nos.set(b, {
          id: b, classe: 'conceito', nome: c.nomeOriginal, resumo: 'Conceito encontrado pela IA',
          rota: `/cerebro/conceito/${encodeURIComponent(c.chave)}`, disciplinas: [],
        });
      }
      ligar(b, true);
    }
    nos.set(id, {
      id, classe: 'ficha', nome: extrairTituloNota(n.texto, n.id), resumo: n.texto.slice(0, 220),
      rota: `/cerebro/nota/${n.id}`, disciplinas: [...disciplinas],
    });
    porFicha.set(n.id, [...linhas.values()]);
  }
  if (!nos.has(centro) && doAssunto.has(centro)) noDeAssunto(doAssunto.get(centro)!);
  if (!nos.has(centro)) return { encontrado: false, nos: [], linhas: [], cortou: false };

  const passaTipo = (l: LinhaMapa) => (filtros.sugestoes || !l.sugestao) && (!filtros.tipo || l.tipo === filtros.tipo);

  // Citações e ligações entre fichas. `universo` limita onde procurar citações.
  const entreFichas = (n: StudyNote, universo: StudyNote[]): LinhaMapa[] => {
    const id = `f:${n.id}`;
    const v = derivarConexoes(n, universo);
    const citacoes: LinhaMapa[] = [
      ...v.saida.map((s) => ({ a: id, b: `f:${s.notaId}`, tipo: 'citacao', rotulo: 'Cita', sugestao: false })),
      ...v.entrada.map((e) => ({ a: `f:${e.notaId}`, b: id, tipo: 'citacao', rotulo: 'Cita', sugestao: false })),
    ];
    const salvas = ligacoesVisiveis(n.id, links, dados.hashes).map((l) => ({
      a: `f:${l.link.nota_a}`, b: `f:${l.link.nota_b}`, tipo: l.tipo,
      rotulo: l.link.nota_a === n.id ? l.rotulo : TIPOS_DE_LINHA.find(([t]) => t === l.tipo)![1],
      sugestao: !l.aceita,
    }));
    return [...citacoes, ...salvas];
  };

  // Profundidade 1
  const centroFicha = fichas.find((n) => `f:${n.id}` === centro);
  const diretas = centroFicha
    ? [...porFicha.get(centroFicha.id)!, ...entreFichas(centroFicha, fichas)]
    : [...porFicha.values()].flat().filter((l) => l.b === centro);

  const naDisciplina = (no: NoMapa) =>
    !filtros.disciplinaId || (no.classe === 'conceito' && !no.disciplinas.length) || no.disciplinas.includes(filtros.disciplinaId);

  // Vizinhos ligados com certeza vêm primeiro, para o corte ser previsível
  const vizinhos = new Map<string, boolean>();
  for (const l of diretas.filter(passaTipo)) {
    const outro = l.a === centro ? l.b : l.a;
    const no = nos.get(outro);
    if (outro === centro || !no || !naDisciplina(no)) continue;
    vizinhos.set(outro, (vizinhos.get(outro) ?? true) && l.sugestao);
  }
  const ordenados = [...vizinhos]
    .sort((x, y) => Number(x[1]) - Number(y[1]) || x[0].localeCompare(y[0]))
    .map(([id]) => id);
  const ids = [centro, ...ordenados.slice(0, MAX_NOS - 1)];
  const dentro = new Set(ids);

  const visiveis = fichas.filter((n) => dentro.has(`f:${n.id}`));
  const todas = [...diretas, ...visiveis.flatMap((n) => [...porFicha.get(n.id)!, ...entreFichas(n, visiveis)])];
  const unicas = new Map<string, LinhaMapa>();
  for (const l of todas) {
    if (l.a === l.b || !dentro.has(l.a) || !dentro.has(l.b) || !passaTipo(l)) continue;
    const chave = `${[l.a, l.b].sort().join('|')}|${l.tipo}`;
    const atual = unicas.get(chave);
    if (!atual || (atual.sugestao && !l.sugestao)) unicas.set(chave, l);
  }
  // As linhas do centro vêm primeiro, para nenhum vizinho ficar solto
  const linhas = [...unicas.values()].sort(
    (x, y) => Number(y.a === centro || y.b === centro) - Number(x.a === centro || x.b === centro),
  );

  return {
    encontrado: true,
    nos: ids.map((id) => nos.get(id)!),
    linhas: linhas.slice(0, MAX_LINHAS),
    cortou: ordenados.length > MAX_NOS - 1 || linhas.length > MAX_LINHAS,
  };
}

/** Centro no meio; vizinhos em dois anéis. Mesma ordem de entrada, mesmo desenho. */
export function posicionar(ids: string[]): Map<string, { x: number; y: number }> {
  const saida = new Map<string, { x: number; y: number }>();
  const resto = ids.slice(1);
  const noPrimeiro = resto.length <= 20 ? resto.length : Math.round(resto.length * 0.38);
  if (ids[0]) saida.set(ids[0], { x: 500, y: 400 });
  resto.forEach((id, i) => {
    const dentro = i < noPrimeiro;
    const total = dentro ? noPrimeiro : resto.length - noPrimeiro;
    const angulo = ((dentro ? i : i - noPrimeiro + 0.5) / total) * 2 * Math.PI - Math.PI / 2;
    const [rx, ry] = dentro ? [250, 200] : [430, 345];
    saida.set(id, { x: Math.round(500 + rx * Math.cos(angulo)), y: Math.round(400 + ry * Math.sin(angulo)) });
  });
  return saida;
}
