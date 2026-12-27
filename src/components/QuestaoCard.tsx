// src/components/QuestaoCard.tsx
import {
  Bookmark,
  BookOpen,
  CalendarDays,
  Check,
  GraduationCap,
  Hand,
  Loader2,
  MessageCircle,
  Scissors,
  X,
} from "lucide-react";
import { Fragment } from "react";
import parse from 'html-react-parser';
import { TextoGrifavel } from "@/components/TextoGrifavel";
import { useComentarioQuestao } from "@/hooks/useComentarioQuestao";
import type {
  AnotacaoQuestao,
  CampoAlvo,
  CorGrifo,
  RectGrifo,
} from "@/lib/anotacoes-types";

export interface AlternativaView {
  letra: string;
  texto: string;
  sublinhados?: { inicio: number; fim: number }[] | null;
  negritos?: { inicio: number; fim: number }[] | null;
  italicos?: { inicio: number; fim: number }[] | null;
}

export interface Intervalo {
  inicio: number;
  fim: number;
}

export interface QuestaoCardProps {
  numero: number;
  total: number;
  ano?: string | number | null;
  area?: string | null;
  instituicao?: string | null;
  enunciado: string;
  sublinhadosEnunciado?: Intervalo[] | null;
  negritosEnunciado?: Intervalo[] | null;
  italicosEnunciado?: Intervalo[] | null;
  imagens?: string[];
  tipo?: "multipla_escolha" | "certo_errado";
  alternativas: AlternativaView[];
  selecionada?: string | null;
  eliminadas?: string[];
  correta?: string | null;
  comentario?: string | null;
  sublinhadosComentario?: Intervalo[] | null;
  negritosComentario?: Intervalo[] | null;
  italicosComentario?: Intervalo[] | null;
  revelar?: boolean;
  permitirEliminar?: boolean;
  marcada?: boolean;
  onSelecionar: (letra: string) => void;
  onEliminar?: (letra: string) => void;
  onMarcar?: () => void;

  // NOVO: ID da questão para lazy loading do comentário
  questaoId?: string | null;

  anotacoes?: AnotacaoQuestao[];
  onGrifar?: (campo: CampoAlvo, cor: CorGrifo, texto: string, rects: RectGrifo[]) => void;
  onRemoverGrifo?: (id: string) => void;
  onTrocarCorGrifo?: (id: string, cor: CorGrifo) => void;
  grifarAtivo?: boolean;

  /** Tamanho da letra: 1 = padrão, 1.2 = 20% maior, 0.9 = 10% menor. */
  escalaFonte?: number;
}

const campoAlternativa = (letra: string): CampoAlvo => `alternativa_${letra}` as CampoAlvo;

// ============================================================
// RENDERIZADOR HÍBRIDO COM LIMPEZA DE ESPAÇOS
// ============================================================
export function TextoFormatado({
  texto,
  sublinhados,
  negritos,
  italicos,
}: {
  texto: string;
  sublinhados?: Intervalo[] | null;
  negritos?: Intervalo[] | null;
  italicos?: Intervalo[] | null;
}) {
  if (!texto) return null;

  let processed = texto;

  processed = processed.replace(
    /\[IMAGEM:\s*(.+?)\]/g,
    '<img src="$1" alt="Imagem" class="my-3 max-h-80 rounded-lg border border-border object-contain" />'
  );

  processed = processed
    .replace(/<p>\s*(&nbsp;|\s)*<\/p>/gi, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/(<br\s*\/?>\s*){3,}/gi, '<br><br>')
    .replace(/\n{3,}/g, '\n\n');

  if (!/<[a-z\/][\s\S]*>/i.test(processed)) {
    processed = processed.replace(/\n/g, '<br>');
  }

  if (/<[a-z\/][\s\S]*>|&[a-z0-9]+;/i.test(processed)) {
    return (
      <div className="[&_p]:mb-2 [&_p]:mt-0 [&_br]:block [&_img]:block">
        {parse(processed)}
      </div>
    );
  }

  const n = texto.length;
  const mask = new Uint8Array(n);
  for (const s of sublinhados ?? []) {
    const a = Math.max(0, s.inicio), b = Math.min(n, s.fim);
    for (let i = a; i < b; i++) mask[i] |= 1;
  }
  for (const s of negritos ?? []) {
    const a = Math.max(0, s.inicio), b = Math.min(n, s.fim);
    for (let i = a; i < b; i++) mask[i] |= 2;
  }
  for (const s of italicos ?? []) {
    const a = Math.max(0, s.inicio), b = Math.min(n, s.fim);
    for (let i = a; i < b; i++) mask[i] |= 4;
  }

  if (mask.every((m) => m === 0)) return <>{texto}</>;

  const partes: React.ReactNode[] = [];
  let i = 0;
  let key = 0;
  while (i < n) {
    const m = mask[i];
    let j = i;
    while (j < n && mask[j] === m) j++;
    const trecho = texto.slice(i, j);

    if (m === 0) {
      partes.push(<Fragment key={key++}>{trecho}</Fragment>);
    } else {
      let node: React.ReactNode = trecho;
      if (m & 1) node = <u>{node}</u>;
      if (m & 2) node = <b>{node}</b>;
      if (m & 4) node = <i>{node}</i>;
      partes.push(<Fragment key={key++}>{node}</Fragment>);
    }
    i = j;
  }
  return <>{partes}</>;
}

export function QuestaoCard({
  numero,
  total,
  ano,
  area,
  instituicao,
  enunciado,
  sublinhadosEnunciado,
  negritosEnunciado,
  italicosEnunciado,
  imagens,
  tipo = "multipla_escolha",
  alternativas,
  selecionada = null,
  eliminadas = [],
  correta = null,
  comentario = null,
  sublinhadosComentario,
  negritosComentario,
  italicosComentario,
  revelar = false,
  permitirEliminar = false,
  marcada = false,
  onSelecionar,
  onEliminar,
  onMarcar,
  questaoId = null,
  anotacoes,
  onGrifar,
  onRemoverGrifo,
  onTrocarCorGrifo,
  grifarAtivo = true,
  escalaFonte = 1,
}: QuestaoCardProps) {
  const isCertoErrado = tipo === "certo_errado";
  // Tamanho dos textos (em rem) multiplicado pela escolha da pessoa
  const fonte = (rem: number) => ({ fontSize: `${(rem * escalaFonte).toFixed(3)}rem` });
  const grifoHabilitado = !!onGrifar;
  const podeGrifar = grifoHabilitado && grifarAtivo;

  // NOVO: lazy loading do comentário — só busca quando `revelar` for true
  const {
    comentario: comentarioResolvido,
    loading: carregandoComentario,
    erro: erroComentario,
  } = useComentarioQuestao(questaoId, comentario, revelar);

  const grifosDoCampo = (campo: CampoAlvo): AnotacaoQuestao[] =>
    (anotacoes ?? []).filter((a) => a.campo_alvo === campo && !a.isdeleted);

  const handleCliqueAlternativa = (letra: string) => {
    const sel = typeof window !== "undefined" ? window.getSelection() : null;
    if (sel && sel.toString().trim().length > 0) return;
    onSelecionar(letra);
  };

  return (
    <article className="overflow-hidden rounded-3xl border border-border bg-surface shadow-sm">
      {/* Cabeçalho: número da questão + chips com ícone */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface-2/50 px-5 py-3.5 lg:px-7">
        <span className="inline-flex items-center gap-2 rounded-full bg-primary/15 px-3.5 py-1.5 font-display text-sm font-bold text-primary">
          Questão {numero}
          <span className="text-xs font-medium opacity-70">de {total}</span>
        </span>

        {instituicao && (
          <ChipMeta
            icone={<GraduationCap className="h-4 w-4" />}
            cor="text-amber-500 bg-amber-500/15"
            titulo="Instituição"
            texto={instituicao}
          />
        )}
        {area && (
          <ChipMeta
            icone={<BookOpen className="h-4 w-4" />}
            cor="text-sky-500 bg-sky-500/15"
            titulo="Área"
            texto={area}
          />
        )}
        {ano !== undefined && ano !== null && ano !== "" && (
          <ChipMeta
            icone={<CalendarDays className="h-4 w-4" />}
            cor="text-emerald-500 bg-emerald-500/15"
            titulo="Ano"
            texto={String(ano)}
          />
        )}

        {onMarcar && (
          <button
            type="button"
            onClick={onMarcar}
            className={[
              "ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition-colors",
              marcada ? "bg-primary text-primary-foreground" : "bg-background/40 text-foreground/70 hover:bg-background/70",
            ].join(" ")}
          >
            <Bookmark className={["h-3.5 w-3.5", marcada ? "fill-current" : ""].join(" ")} />
            {marcada ? "Marcada" : "Marcar"}
          </button>
        )}
      </div>

      <div className="p-5 lg:p-7">
        {grifoHabilitado ? (
          <TextoGrifavel
            grifos={grifosDoCampo("enunciado")}
            ativo={podeGrifar}
            onGrifar={(cor, texto, rects) => onGrifar!("enunciado", cor, texto, rects)}
            onRemover={onRemoverGrifo}
            onTrocarCor={onTrocarCorGrifo}
          >
            <div className="leading-relaxed" style={fonte(0.9375)}>
              <TextoFormatado
                texto={enunciado}
                sublinhados={sublinhadosEnunciado}
                negritos={negritosEnunciado}
                italicos={italicosEnunciado}
              />
            </div>
          </TextoGrifavel>
        ) : (
          <div className="leading-relaxed" style={fonte(0.9375)}>
            <TextoFormatado
              texto={enunciado}
              sublinhados={sublinhadosEnunciado}
              negritos={negritosEnunciado}
              italicos={italicosEnunciado}
            />
          </div>
        )}

        {imagens && imagens.length > 0 && (
          <div className="mt-4 space-y-3">
            {imagens.map((url, i) => (
              <img
                key={i}
                src={url}
                alt={`Imagem da questão ${numero}`}
                className="max-h-80 rounded-lg border border-border object-contain"
              />
            ))}
          </div>
        )}

        <p className="mt-6 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Hand className="h-3.5 w-3.5 shrink-0 text-violet-500" />
          <span>
            {isCertoErrado ? "Escolha Certo ou Errado" : permitirEliminar ? "Toque na alternativa para responder · use a tesoura para eliminar" : "Toque na alternativa para responder"}
            {grifoHabilitado && podeGrifar && <> · selecione um trecho para grifar</>}
          </span>
        </p>

        {!isCertoErrado && (
          <div className="mt-2.5 space-y-2.5">
            {alternativas.map((a) => {
              const isSel = selecionada === a.letra;
              const isCorreta = revelar && correta === a.letra;
              const isErrada = revelar && isSel && correta !== a.letra;
              const cut = eliminadas.includes(a.letra);
              const campo = campoAlternativa(a.letra);
              const grifosAlt = grifosDoCampo(campo);

              const borderCls = isCorreta
                ? "border-green-500 bg-green-500/15"
                : isErrada
                ? "border-destructive bg-destructive/15"
                : isSel
                ? "border-primary bg-primary/10"
                : "border-border/60 bg-muted/60 hover:border-primary/40 hover:bg-surface-2";

              return (
                <div
                  key={a.letra}
                  className={`flex items-center gap-2 rounded-2xl border-2 p-2.5 transition-colors ${borderCls}`}
                  style={fonte(0.875)}
                >
                  {permitirEliminar && onEliminar && (
                    <button
                      type="button"
                      onClick={() => onEliminar(a.letra)}
                      aria-label={`Eliminar ${a.letra}`}
                      title="Eliminar alternativa"
                      className={`grid h-8 w-8 shrink-0 place-items-center rounded-full transition-colors ${
                        cut ? "bg-rose-500/20 text-rose-500" : "text-muted-foreground hover:bg-rose-500/10 hover:text-rose-500"
                      }`}
                    >
                      <Scissors className="h-4 w-4" />
                    </button>
                  )}
                  <div
                    role="button"
                    tabIndex={cut ? -1 : 0}
                    aria-disabled={cut}
                    onClick={() => !cut && handleCliqueAlternativa(a.letra)}
                    onKeyDown={(e) => {
                      if (cut) return;
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleCliqueAlternativa(a.letra);
                      }
                    }}
                    className={`flex flex-1 items-center gap-3 text-left ${cut ? "cursor-not-allowed" : "cursor-pointer"}`}
                  >
                    <span
                      className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 text-xs font-bold ${
                        isSel && !revelar ? "border-primary bg-primary text-primary-foreground" : "border-border"
                      }`}
                    >
                      {isCorreta ? <Check className="h-4 w-4 text-green-500" /> : isErrada ? <X className="h-4 w-4 text-destructive" /> : a.letra}
                    </span>
                    {grifoHabilitado ? (
                      <TextoGrifavel
                        grifos={grifosAlt}
                        ativo={podeGrifar && !cut}
                        onGrifar={(cor, texto, rects) => onGrifar!(campo, cor, texto, rects)}
                        onRemover={onRemoverGrifo}
                        onTrocarCor={onTrocarCorGrifo}
                      >
                        <div className={cut ? "text-muted-foreground line-through opacity-60" : ""}>
                          <TextoFormatado texto={a.texto} sublinhados={a.sublinhados} negritos={a.negritos} italicos={a.italicos} />
                        </div>
                      </TextoGrifavel>
                    ) : (
                      <div className={cut ? "text-muted-foreground line-through opacity-60" : ""}>
                        <TextoFormatado texto={a.texto} sublinhados={a.sublinhados} negritos={a.negritos} italicos={a.italicos} />
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {isCertoErrado && (
          <div className="mt-2.5 grid grid-cols-2 gap-3">
            {alternativas.map((a) => {
              const isSel = selecionada === a.letra;
              const isCorreta = revelar && correta === a.letra;
              const isErrada = revelar && isSel && correta !== a.letra;
              const campo = campoAlternativa(a.letra);
              const grifosAlt = grifosDoCampo(campo);

              const cls = isCorreta
                ? "border-green-500 bg-green-500/15"
                : isErrada
                ? "border-destructive bg-destructive/15"
                : isSel
                ? "border-primary bg-primary/10"
                : "border-border/60 bg-muted/60 hover:border-primary/40 hover:bg-surface-2";

              return (
                <div
                  key={a.letra}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleCliqueAlternativa(a.letra)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleCliqueAlternativa(a.letra);
                    }
                  }}
                  className={`rounded-2xl border-2 p-4 text-center transition-colors cursor-pointer ${cls}`}
                >
                  {grifoHabilitado ? (
                    <TextoGrifavel
                      grifos={grifosAlt}
                      ativo={podeGrifar}
                      onGrifar={(cor, texto, rects) => onGrifar!(campo, cor, texto, rects)}
                      onRemover={onRemoverGrifo}
                      onTrocarCor={onTrocarCorGrifo}
                    >
                      <div style={fonte(0.875)} className={`font-display font-semibold ${isCorreta ? "text-green-500" : isErrada ? "text-destructive" : isSel ? "text-primary" : "text-foreground/70"}`}>
                        <TextoFormatado texto={a.texto} sublinhados={a.sublinhados} negritos={a.negritos} italicos={a.italicos} />
                      </div>
                    </TextoGrifavel>
                  ) : (
                    <div style={fonte(0.875)} className={`font-display font-semibold ${isCorreta ? "text-green-500" : isErrada ? "text-destructive" : isSel ? "text-primary" : "text-foreground/70"}`}>
                      <TextoFormatado texto={a.texto} sublinhados={a.sublinhados} negritos={a.negritos} italicos={a.italicos} />
                    </div>
                  )}
                  {isSel && !revelar && <div className="mt-1 text-[10px] text-foreground/40">Selecionado</div>}
                </div>
              );
            })}
          </div>
        )}

        {revelar && (carregandoComentario || comentarioResolvido || erroComentario) && (
          <div className="mt-6 rounded-2xl border border-border/60 bg-muted p-4">
            <p className="flex items-center gap-2 text-sm font-bold text-blue-500">
              <MessageCircle className="h-4 w-4 fill-current" />
              Comentário
              {carregandoComentario && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            </p>

            {carregandoComentario ? (
              <p className="mt-2 text-xs text-muted-foreground italic">
                Carregando comentário...
              </p>
            ) : erroComentario ? (
              <p className="mt-2 text-xs text-accent">
                Erro ao carregar comentário: {erroComentario}
              </p>
            ) : comentarioResolvido ? (
              grifoHabilitado ? (
                <TextoGrifavel
                  grifos={grifosDoCampo("comentario")}
                  ativo={podeGrifar}
                  onGrifar={(cor, texto, rects) => onGrifar!("comentario", cor, texto, rects)}
                  onRemover={onRemoverGrifo}
                  onTrocarCor={onTrocarCorGrifo}
                >
                  <div className="mt-2 leading-relaxed text-muted-foreground" style={fonte(0.875)}>
                    <TextoFormatado texto={comentarioResolvido} sublinhados={sublinhadosComentario} negritos={negritosComentario} italicos={italicosComentario} />
                  </div>
                </TextoGrifavel>
              ) : (
                <div className="mt-2 leading-relaxed text-muted-foreground" style={fonte(0.875)}>
                  <TextoFormatado texto={comentarioResolvido} sublinhados={sublinhadosComentario} negritos={negritosComentario} italicos={italicosComentario} />
                </div>
              )
            ) : null}

            {selecionada && correta && (
              <div className="mt-3 flex gap-4 text-xs">
                <span>Sua resposta: <b>{selecionada}</b></span>
                <span>Resposta correta: <b className="text-green-500">{correta}</b></span>
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

// Chip com ícone colorido (instituição, área, ano)
function ChipMeta({
  icone,
  cor,
  titulo,
  texto,
}: {
  icone: React.ReactNode;
  cor: string;
  titulo: string;
  texto: string;
}) {
  return (
    <span
      title={titulo}
      className="inline-flex max-w-full items-center gap-2 rounded-full border border-border/60 bg-background/40 py-1 pl-1 pr-3 text-xs font-medium"
    >
      <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${cor}`}>{icone}</span>
      <span className="truncate">{texto}</span>
    </span>
  );
}
