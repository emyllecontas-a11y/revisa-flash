// Barra de ferramentas + camada de desenho por cima de uma questão.
// Quem usa o quadro é responsável por salvar e apagar os traços.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentProps, type MutableRefObject } from 'react';
import { Redo2, Trash2, Undo2 } from 'lucide-react';
import { QuestaoCard } from '@/components/QuestaoCard';
import type { CorGrifo } from '@/lib/anotacoes-types';
import { CamadaCaneta, type FerramentaCaneta, type PontoTraco, type TracoApagado } from '@/components/CamadaCaneta';
import { OpacidadeGrifo } from '@/components/OpacidadeGrifo';
import { PainelCaneta } from '@/components/PainelCaneta';
import { CORES_NEON, useOpacidadeGrifo } from '@/lib/coresGrifo';
import { useTheme } from '@/contexts/ThemeContext';
import { BotaoFavorito, BotaoTelaCheia, BotaoTema, ControleFonte, ListaFavoritas, botaoIcone } from '@/components/ControlesQuestao';
import { BotaoAtalhosMesa } from '@/components/AtalhosMesa';
import { BotaoComentarios } from '@/components/ComentariosQuestao';
import { useComentarioQuestao } from '@/hooks/useComentarioQuestao';
import { comboDoEvento, estaGravandoAtalho, lerAtalhosMesa } from '@/lib/atalhosMesa';
import { alternarModoFoco, registrarUsoModoFoco } from '@/lib/modoFoco';
import { chaveDaQuestao } from '@/services/questaoComentariosService';
import {
  ESCALA_PADRAO,
  alternarFavorita,
  lerEscalaFonte,
  resumirEnunciado,
  restaurarFonte,
  useEscalaFonte,
  useFavoritas,
} from '@/lib/preferenciasQuestao';

const botao = (ativo: boolean) =>
  `rounded-full border border-border px-3 h-9 text-xs font-medium text-foreground ${ativo ? 'bg-primary/30' : 'bg-surface'}`;

// Ferramenta compartilhada entre todas as questões na tela, com um único ouvinte de atalhos
let estado = {
  ferramenta: null as FerramentaCaneta | null,
  anterior: null as FerramentaCaneta | null, // ferramenta usada antes da borracha (tecla X volta para ela)
  cor: 'blue', grossura: 1, endireitar: true, suavizar: true,
};
const ouvintes = new Set<() => void>();
const mudar = (parte: Partial<typeof estado>) => {
  if (parte.ferramenta === 'borracha' && estado.ferramenta !== 'borracha') {
    parte = { ...parte, anterior: estado.ferramenta ?? 'caneta' };
  }
  estado = { ...estado, ...parte };
  ouvintes.forEach((avisar) => avisar());
};
const alternar = (f: FerramentaCaneta) => mudar({ ferramenta: estado.ferramenta === f ? null : f });

// Desfazer / refazer da questão em que a pessoa mexeu por último
interface Api { desfazer: () => boolean; refazer: () => boolean }
let ativo: MutableRefObject<Api> | null = null;

// Botão 1 da mesa: um toque = lápis; dois toques rápidos = marca-texto
let ultimoToqueBotao1 = -Infinity;
const acaoBotao1 = (instante: number) => {
  if (instante - ultimoToqueBotao1 <= lerAtalhosMesa().janelaMs) {
    ultimoToqueBotao1 = -Infinity; // o próximo toque começa de novo
    mudar({ ferramenta: 'marca' });
  } else {
    ultimoToqueBotao1 = instante;
    mudar({ ferramenta: 'caneta' });
  }
};
// Botão 2 da mesa: borracha; apertando de novo, volta para a ferramenta de antes
const acaoBotao2 = () =>
  mudar({ ferramenta: estado.ferramenta === 'borracha' ? (estado.anterior ?? 'caneta') : 'borracha' });

const aoTeclar = (ev: KeyboardEvent) => {
  if (estaGravandoAtalho()) return; // o painel "Botões da mesa" está esperando uma tecla
  if ((ev.target as HTMLElement).closest?.('input, textarea, select, [contenteditable="true"]')) return;
  const tecla = ev.key.toLowerCase();

  // Ctrl+Z desfaz; Ctrl+Y ou Ctrl+Shift+Z refaz
  if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && (tecla === 'z' || tecla === 'y')) {
    const api = ativo?.current;
    if (!api) return;
    const refazer = tecla === 'y' || ev.shiftKey;
    if (refazer ? api.refazer() : api.desfazer()) {
      ev.preventDefault();
      ev.stopPropagation();
    }
    return;
  }

  const trata = (acao: () => void) => {
    ev.preventDefault();
    ev.stopPropagation(); // senão C e E também marcariam a alternativa
    acao();
  };

  // Teclas que a pessoa gravou para os botões da caneta (podem ter Ctrl/Shift/Alt)
  const combo = comboDoEvento(ev);
  if (!combo) return;
  const { botao1, botao2 } = lerAtalhosMesa();
  if (combo === botao1) {
    if (!ev.repeat) trata(() => acaoBotao1(ev.timeStamp));
    else ev.preventDefault();
    return;
  }
  if (combo === botao2) {
    if (!ev.repeat) trata(acaoBotao2);
    else ev.preventDefault();
    return;
  }

  if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.repeat) return;
  // T liga/desliga a tela cheia (só a questão)
  if (tecla === 't') return trata(alternarModoFoco);
  // C = botão 1, E e X = botão 2, M = marca-texto (funcionam mesmo sem gravar nada)
  if (tecla === 'c') return trata(() => acaoBotao1(ev.timeStamp));
  if (tecla === 'e' || tecla === 'x') return trata(acaoBotao2);
  if (tecla === 'm') return trata(() => alternar('marca'));
};

function assinar(avisar: () => void) {
  if (ouvintes.size === 0) {
    window.addEventListener('keydown', aoTeclar, true);
    document.body.style.overscrollBehaviorX = 'none';
  }
  ouvintes.add(avisar);
  return () => {
    ouvintes.delete(avisar);
    if (ouvintes.size === 0) {
      window.removeEventListener('keydown', aoTeclar, true);
      document.body.style.overscrollBehaviorX = '';
      estado = { ...estado, ferramenta: null };
    }
  };
}

// Largura do cartão no computador. Com rabiscos, o texto quebra sempre nesta largura
// e a questão inteira encolhe em telas menores, para o risco não sair do lugar.
const LARGURA = 720;

// ----- Histórico (desfazer / refazer) -----
// Um traço guardado: onGrifar não devolve o id, então o id é descoberto quando o traço
// aparece na lista de anotações (casando pelo tamanho e pelo primeiro ponto).
interface Entrada { rects: PontoTraco[]; cor: string; id?: string; remover?: boolean }
interface Op { tipo: 'criar' | 'apagar'; entradas: Entrada[] }
interface Historico {
  chave: string;
  feitos: Op[];
  desfeitos: Op[];
  pendentes: Entrada[];
  conhecidos: Set<string>;
}
const LIMITE_HISTORICO = 100;

type PropsQuestao = ComponentProps<typeof QuestaoCard> & {
  /**
   * Identificador usado para favoritar (ex.: "lista:123"). Se não vier, usa a
   * questaoId do banco ("banco:123"). Sem nenhum dos dois, o botão de favoritar fica desativado.
   */
  idFavorito?: string | null;
};

export function QuestaoComCaneta({ idFavorito, ...props }: PropsQuestao) {
  const chave = String(props.questaoId);
  const todas = props.anotacoes ?? [];
  const ehDesenho = (a: (typeof todas)[number]) => !!(a.rects[0] as PontoTraco | undefined)?.ink;
  const tracos = todas
    .filter((a) => !a.isdeleted && ehDesenho(a))
    .map((a) => ({ id: a.id, color: (a.rects[0] as PontoTraco).c ?? a.cor, rects: a.rects as PontoTraco[] }));
  const { ferramenta, cor, grossura, endireitar, suavizar } = useSyncExternalStore(
    assinar, () => estado, () => estado
  );
  const opacidade = useOpacidadeGrifo();
  const escalaFonte = useEscalaFonte();
  const fonteAlterada = Math.abs(escalaFonte - ESCALA_PADRAO) > 0.001;
  const favoritas = useFavoritas();
  const idFav = idFavorito ?? (props.questaoId ? `banco:${props.questaoId}` : null);
  const favorita = idFav ? favoritas.some((f) => f.id === idFav) : false;
  // Comentários: a chave é igual para todas as usuárias; o oficial vem do banco (mesmo sem responder)
  const altKey = (props.alternativas ?? []).map((a) => `${a.letra}${a.texto}`).join('|');
  const chaveComentarios = useMemo(
    () => chaveDaQuestao({ questaoId: props.questaoId, enunciado: props.enunciado, alternativas: props.alternativas }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [props.questaoId, props.enunciado, altKey]
  );
  const { comentario: comentarioOficial } = useComentarioQuestao(props.questaoId, props.comentario, true);

  const area = useRef<HTMLDivElement>(null);
  const moldura = useRef<HTMLDivElement>(null);
  const [disponivel, setDisponivel] = useState(LARGURA);
  const [textoGrande, setTextoGrande] = useState(false);
  const [, setVersao] = useState(0);
  const atualizarBotoes = () => setVersao((v) => v + 1);

  // ----- Histórico desta questão (zera ao trocar de questão) -----
  const hist = useRef<Historico | null>(null);
  if (!hist.current || hist.current.chave !== chave) {
    hist.current = { chave, feitos: [], desfeitos: [], pendentes: [], conhecidos: new Set(tracos.map((t) => t.id)) };
  }
  const H = () => hist.current!;

  // Descobre o id dos traços que acabaram de ser salvos (e remove os que o desfazer pediu cedo demais)
  useEffect(() => {
    const h = H();
    for (const t of tracos) {
      if (h.conhecidos.has(t.id)) continue;
      h.conhecidos.add(t.id);
      let i = h.pendentes.findIndex(
        (e) =>
          e.rects.length === t.rects.length &&
          Math.abs(e.rects[0].x1 - t.rects[0].x1) < 1e-6 &&
          Math.abs(e.rects[0].y1 - t.rects[0].y1) < 1e-6
      );
      if (i < 0 && h.pendentes.length === 1) i = 0;
      if (i < 0) continue;
      const [e] = h.pendentes.splice(i, 1);
      e.id = t.id;
      if (e.remover) {
        e.remover = false;
        props.onRemoverGrifo?.(t.id);
      }
    }
  });

  // Fora das questões o modo "tela cheia" desliga sozinho
  useEffect(() => registrarUsoModoFoco(), []);

  const corGrifo = (c: string): CorGrifo => (['black', 'preto', 'branco'].includes(c) ? 'blue' : (c as CorGrifo));
  // o banco só conhece as cores dos grifos; a cor real vai dentro dos pontos
  const salvar = (rects: PontoTraco[], c: string) =>
    props.onGrifar?.('enunciado', corGrifo(c), '[desenho]', rects.map((p) => ({ ...p, c })));

  const executar = (op: Op, adicionar: boolean) => {
    for (const e of op.entradas) {
      if (adicionar) {
        e.id = undefined;
        e.remover = false;
        H().pendentes.push(e);
        salvar(e.rects, e.cor);
      } else if (e.id) {
        props.onRemoverGrifo?.(e.id);
      } else {
        e.remover = true; // ainda está sendo salvo: remove assim que o id aparecer
      }
    }
  };

  const registrarOp = (op: Op) => {
    const h = H();
    h.feitos.push(op);
    if (h.feitos.length > LIMITE_HISTORICO) h.feitos.shift();
    h.desfeitos = [];
    ativo = api;
    atualizarBotoes();
  };

  const desfazer = (): boolean => {
    const h = H();
    const op = h.feitos.pop();
    if (!op) return false;
    executar(op, op.tipo === 'apagar'); // desfazer um "apagar" coloca o traço de volta
    h.desfeitos.push(op);
    atualizarBotoes();
    return true;
  };

  const refazer = (): boolean => {
    const h = H();
    const op = h.desfeitos.pop();
    if (!op) return false;
    executar(op, op.tipo === 'criar');
    h.feitos.push(op);
    atualizarBotoes();
    return true;
  };

  const api = useRef<Api>({ desfazer, refazer });
  api.current = { desfazer, refazer };
  useEffect(() => () => { if (ativo === api) ativo = null; }, []);

  const apagou = (lista: TracoApagado[]) =>
    registrarOp({ tipo: 'apagar', entradas: lista.map((t) => ({ id: t.id, rects: t.rects, cor: t.color })) });

  const limpar = () => {
    if (!tracos.length) return;
    if (!window.confirm('Apagar todos os rabiscos desta questão? (dá para desfazer com Ctrl+Z)')) return;
    const entradas = tracos.map((t) => ({ id: t.id, rects: t.rects, cor: t.color }));
    registrarOp({ tipo: 'apagar', entradas });
    entradas.forEach((e) => props.onRemoverGrifo?.(e.id));
  };

  // no tema escuro o "preto" vira branco, senão não aparece
  const { theme } = useTheme();
  const escuro = theme === 'escuro';
  // mesmas cores neon dos grifos e do PDF (paleta única em lib/coresGrifo.ts)
  // "black" é o preto antigo (virava branco no tema escuro): fica só para desenhar traços já salvos.
  const cores = {
    ...CORES_NEON,
    black: { label: 'Preto', dot: escuro ? '#F5F5F5' : '#111111' },
    preto: { label: 'Preto', dot: '#000000' },
    branco: { label: 'Branco', dot: '#FFFFFF' },
  };
  // cores que aparecem no painel (o branco só faz sentido no tema escuro)
  const coresPainel: Record<string, { label: string; dot: string }> = {
    ...CORES_NEON,
    preto: cores.preto,
    ...(escuro ? { branco: cores.branco } : {}),
  };

  useEffect(() => {
    const el = moldura.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setDisponivel(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (ferramenta) setTextoGrande(false);
  }, [ferramenta]);

  // Ao escolher a caneta/marca-texto/borracha com a letra diferente do padrão, a letra volta
  // ao normal: os rabiscos são guardados pela posição na tela e só batem com o texto no tamanho padrão.
  useEffect(() => {
    if (ferramenta && Math.abs(lerEscalaFonte() - ESCALA_PADRAO) > 0.001) restaurarFonte();
  }, [ferramenta]);

  const telaMenor = disponivel < LARGURA;
  const temDesenho = tracos.length > 0 || ferramenta !== null;
  // Com a letra fora do padrão o texto quebra em outros lugares, então os rabiscos ficam escondidos
  const ampliado = (telaMenor && textoGrande) || fonteAlterada;
  const fixo = temDesenho && !ampliado;
  const escondeuRabiscos = fonteAlterada && tracos.length > 0;

  const aoMudarFonte = () => mudar({ ferramenta: null });
  const aoFavoritar = () => {
    if (!idFav) return;
    alternarFavorita({
      id: idFav,
      resumo: resumirEnunciado(props.enunciado),
      area: props.area ?? null,
      instituicao: props.instituicao ?? null,
      ano: props.ano ?? null,
    });
  };
  const novo = (pontos: PontoTraco[]) => {
    // Um toque em cima de um botão (alternativa) continua valendo como clique
    const r = area.current!.getBoundingClientRect();
    const p0 = pontos[0];
    const toque = pontos.every((p) => Math.hypot(p.x1 - p0.x1, p.y1 - p0.y1) * r.width < 5);
    if (toque) {
      const alvo = document
        .elementsFromPoint(r.left + p0.x1 * r.width, r.top + p0.y1 * r.width)
        .find((el) => area.current!.contains(el) && !el.closest('svg[data-caneta]'))
        ?.closest<HTMLElement>('button, a, label, [role="button"]');
      if (alvo) return alvo.click();
    }
    const rects = pontos.map((p) => ({ ...p, c: cor }));
    const entrada: Entrada = { rects, cor };
    H().pendentes.push(entrada);
    registrarOp({ tipo: 'criar', entradas: [entrada] });
    salvar(rects, cor);
  };

  const podeDesfazer = H().feitos.length > 0;
  const podeRefazer = H().desfeitos.length > 0;
  const botaoHistorico = (habilitado: boolean) =>
    `${botaoIcone(false)} ${habilitado ? '' : 'cursor-not-allowed opacity-40'}`;

  return (
    <div>
      <div className="sticky top-0 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-border/60 bg-background/95 px-2 py-2 backdrop-blur">
        <BotaoFavorito favorita={favorita} onAlternar={aoFavoritar} desabilitado={!idFav} />
        <ListaFavoritas />
        <BotaoComentarios chave={chaveComentarios} comentarioOficial={comentarioOficial} />

        <span className="mx-0.5 hidden h-6 w-px bg-border sm:block" aria-hidden />

        <PainelCaneta
          ferramenta={ferramenta}
          cor={cor}
          grossura={grossura}
          endireitar={endireitar}
          suavizar={suavizar}
          cores={coresPainel}
          onFerramenta={(f) => mudar({ ferramenta: f })}
          onCor={(c) => mudar({ cor: c })}
          onGrossura={(g) => mudar({ grossura: g })}
          onEndireitar={(v) => mudar({ endireitar: v })}
          onSuavizar={(v) => mudar({ suavizar: v })}
          classeBotao={botaoIcone}
          rotuloClassName="hidden"
          iconeClassName="h-5 w-5 text-purple-500"
        />
        <OpacidadeGrifo
          className={`${botaoIcone(false)}`}
          rotuloClassName="hidden"
          iconeClassName="h-5 w-5 text-teal-500"
        />

        <button
          type="button"
          onClick={desfazer}
          disabled={!podeDesfazer}
          aria-label="Desfazer (Ctrl+Z)"
          title="Desfazer (Ctrl+Z)"
          className={botaoHistorico(podeDesfazer)}
        >
          <Undo2 className="h-5 w-5 text-sky-500" />
        </button>
        <button
          type="button"
          onClick={refazer}
          disabled={!podeRefazer}
          aria-label="Refazer (Ctrl+Y)"
          title="Refazer (Ctrl+Y)"
          className={botaoHistorico(podeRefazer)}
        >
          <Redo2 className="h-5 w-5 text-sky-500" />
        </button>
        <BotaoAtalhosMesa />
        {tracos.length > 0 && (
          <button
            type="button"
            onClick={limpar}
            aria-label="Apagar todos os rabiscos desta questão"
            title="Apagar todos os rabiscos desta questão"
            className={botaoIcone(false)}
          >
            <Trash2 className="h-5 w-5 text-rose-500" />
          </button>
        )}

        <span className="mx-0.5 hidden h-6 w-px bg-border sm:block" aria-hidden />

        <ControleFonte aoMudar={aoMudarFonte} />
        <BotaoTema />
        <BotaoTelaCheia />

        {telaMenor && temDesenho && !fonteAlterada && (
          <button type="button" className={`${botao(textoGrande)} ml-auto`}
            onClick={() => { setTextoGrande((v) => !v); mudar({ ferramenta: null }); }}>
            {textoGrande ? 'Mostrar rabiscos' : 'Texto grande'}
          </button>
        )}
        {escondeuRabiscos && (
          <span className="ml-auto text-[11px] text-foreground/60">
            Rabiscos escondidos: a letra não está no padrão.{' '}
            <button type="button" onClick={restaurarFonte} className="font-semibold text-primary underline">
              Voltar ao padrão
            </button>
          </span>
        )}
      </div>
      <div ref={moldura}>
      <div
        ref={area}
        className="relative"
        style={fixo ? { width: LARGURA, zoom: Math.min(1, disponivel / LARGURA) } : undefined}
        onPointerDownCapture={() => { ativo = api; }}
      >
        <QuestaoCard {...props} escalaFonte={escalaFonte} anotacoes={todas.filter((a) => !ehDesenho(a))} />
        {!ampliado && <CamadaCaneta
          key={chave}
          tracos={tracos}
          ferramenta={ferramenta}
          cor={cor}
          grossura={grossura}
          endireitar={endireitar}
          suavizar={suavizar}
          cores={cores}
          opacidadeMarca={opacidade}
          fundoQuestao
          onNovo={novo}
          onApagar={(id) => props.onRemoverGrifo?.(id)}
          onApagados={apagou}
        />}
      </div>
      </div>
    </div>
  );
}
