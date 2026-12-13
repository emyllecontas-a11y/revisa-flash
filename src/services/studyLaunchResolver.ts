// src/services/studyLaunchResolver.ts
// Funções PURAS para casar os nomes que vêm do calendário (disciplina, tópico)
// com os cadastrados no app. Tudo é comparado de forma normalizada
// (minúsculas, sem acento, espaços colapsados), porque disciplina e tópico
// são ligados por TEXTO, não por ID.

/** Minúsculas, sem acentos, sem pontuação solta, espaços colapsados. */
export function normalizar(txt: string | null | undefined): string {
  return (txt ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function acharPorNome<T extends { name: string }>(
  nome: string | null | undefined,
  lista: T[],
): T | null {
  const alvo = normalizar(nome);
  if (!alvo) return null;

  // 1) igualdade normalizada
  const igual = lista.find(item => normalizar(item.name) === alvo);
  if (igual) return igual;

  // 2) "contém" em qualquer direção — só se houver UMA única candidata (evita chute)
  const candidatas = lista.filter(item => {
    const n = normalizar(item.name);
    return n.length > 0 && (n.includes(alvo) || alvo.includes(n));
  });
  return candidatas.length === 1 ? candidatas[0] : null;
}

export function acharDisciplina<T extends { name: string }>(
  nomeEvento: string | null | undefined,
  disciplinas: T[],
): T | null {
  return acharPorNome(nomeEvento, disciplinas);
}

export function acharTopico<T extends { name: string }>(
  nomeEvento: string | null | undefined,
  topicos: T[],
): T | null {
  return acharPorNome(nomeEvento, topicos);
}

// ---------------------------------------------------------------------------
// Aulas: descobrir para onde levar a usuária ao clicar em "Abrir aula + sessão".
// As aulas se ligam a disciplina/assunto/subassunto por TEXTO, e as URLs usam
// "slugs" (mesma regra de AulasDataContext.slugDisciplina e topicosUtils.slugTexto).
// ---------------------------------------------------------------------------

export interface AulaBasica {
  id: string;
  titulo: string;
  disciplina: string;
  assunto: string;
  subassunto: string | null;
  ordem: number;
}

export interface EventoParaAula {
  discipline?: string | null;
  taskName?: string | null;
  topicName?: string | null;
  lessonTopic?: string | null;
  lessonDescription?: string | null;
}

export type NivelRotaAula = "aula" | "subtopico" | "topico" | "disciplina" | "todas";

export interface RotaAula {
  url: string;
  nivel: NivelRotaAula;
}

/** "Fonética e Fonologia" -> "fonetica-e-fonologia" (igual ao slug usado nas URLs de /aulas). */
export function slugUrl(nome: string): string {
  const slug = (nome || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "geral";
}

/** Quebra textos como "Tempos verbais + Desinências verbais" em pedaços pesquisáveis. */
function pedacos(txt: string | null | undefined): string[] {
  const bruto = (txt ?? "").trim();
  if (!bruto) return [];
  const partes = bruto
    .split(/\s*(?:\+|;|,|\/|\n)\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  return Array.from(new Set([bruto, ...partes]));
}

function tituloCasaComPedaco(titulo: string, pedaco: string): boolean {
  const t = normalizar(titulo);
  const p = normalizar(pedaco);
  if (p.length < 4 || t.length === 0) return false;
  if (t === p || t.includes(p)) return true;
  return t.length >= 6 && p.includes(t);
}

/**
 * Melhor rota possível: aula exata > subtópico > tópico > disciplina > lista de disciplinas.
 * Nunca falha: se não achar nada, devolve /aulas.
 */
export function resolverRotaAula(evento: EventoParaAula, aulas: AulaBasica[]): RotaAula {
  const todas: RotaAula = { url: "/aulas", nivel: "todas" };
  if (aulas.length === 0) return todas;

  // 1) Disciplina
  const nomesDisc = Array.from(new Set(aulas.map((a) => a.disciplina))).map((name) => ({ name }));
  const disc = acharDisciplina(evento.discipline || evento.taskName, nomesDisc);
  if (!disc) return todas;
  const slugDisc = slugUrl(disc.name);
  const daDisciplina = aulas
    .filter((a) => a.disciplina === disc.name)
    .sort((a, b) => a.ordem - b.ordem);
  const soDisciplina: RotaAula = { url: `/aulas/${slugDisc}`, nivel: "disciplina" };

  // 2) Tópico (assunto) e, se houver, subtópico
  const assuntos = Array.from(new Set(daDisciplina.map((a) => a.assunto))).map((name) => ({ name }));
  const subs = Array.from(
    new Map(
      daDisciplina
        .filter((a) => a.subassunto)
        .map((a) => [`${a.assunto}||${a.subassunto}`, { name: a.subassunto as string, assunto: a.assunto }]),
    ).values(),
  );

  let assuntoNome: string | null = null;
  let subNome: string | null = null;
  const candidatos = [...pedacos(evento.topicName), ...pedacos(evento.lessonTopic)];
  for (const texto of candidatos) {
    const a = acharTopico(texto, assuntos);
    if (a) {
      assuntoNome = a.name;
      break;
    }
    const s = acharTopico(texto, subs);
    if (s) {
      assuntoNome = s.assunto;
      subNome = s.name;
      break;
    }
  }
  if (!assuntoNome) return soDisciplina;

  const slugAssunto = slugUrl(assuntoNome);
  const rotaTopico: RotaAula = { url: `/aulas/${slugDisc}/topico/${slugAssunto}`, nivel: "topico" };
  const rotaSub: RotaAula | null = subNome
    ? { url: `/aulas/${slugDisc}/topico/${slugAssunto}/${slugUrl(subNome)}`, nivel: "subtopico" }
    : null;

  // 3) Aula exata: título parecido com o "o que fazer hoje"
  const doTopico = daDisciplina.filter(
    (a) => a.assunto === assuntoNome && (subNome === null || a.subassunto === subNome),
  );
  for (const p of pedacos(evento.lessonDescription)) {
    const achada = doTopico.find((a) => tituloCasaComPedaco(a.titulo, p));
    if (achada) return { url: `/aulas/${slugDisc}/${achada.id}`, nivel: "aula" };
  }

  return rotaSub ?? rotaTopico;
}
