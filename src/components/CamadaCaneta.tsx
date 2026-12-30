// Camada de desenho à mão livre sobre a página do PDF (mouse, dedo ou caneta).
import { memo, useEffect, useRef, useState } from 'react';
import { distPontoSeg, distSegSeg, ehReta, reconhecerFechada, simplificar, type P } from '@/lib/formas-caneta';

export type FerramentaCaneta = 'caneta' | 'marca' | 'borracha';

// Cada ponto é gravado como um retângulo de área zero (mesmo formato dos grifos).
export interface PontoTraco {
  x1: number; y1: number; x2: number; y2: number;
  ink?: 'caneta' | 'marca';
  c?: string; // cor real do traço (nos desenhos de questões)
  g?: number; // grossura escolhida (1 = média)
  p?: number; // pressão (0 a 1), só quando vem de uma caneta
}

/** Traço que a borracha apagou (guardado para poder desfazer). */
export interface TracoApagado { id: string; color: string; rects: PontoTraco[] }

interface Props {
  tracos: { id: string; color: string; rects: PontoTraco[] }[];
  ferramenta: FerramentaCaneta | null; // null = só exibe
  cor: string;
  grossura: number;
  endireitar: boolean;
  suavizar: boolean;
  fundoQuestao?: boolean; // y relativo à largura e sem mesclagem (tema escuro)
  cores: Record<string, { dot: string }>;
  opacidadeMarca?: number; // opacidade do marca-texto (0 a 1); o lápis é sempre sólido
  onNovo: (pontos: PontoTraco[]) => void;
  onApagar: (id: string) => void;
  /** Chamado ao soltar a borracha, com todos os traços apagados naquele gesto (para desfazer). */
  onApagados?: (lista: TracoApagado[]) => void;
}

// Estabilização igual à do Xournal++: "pesos gaussianos baseados em velocidade", sem pré-processador
const SIGMA = 0.7;
const ENCAIXE = 0.18;      // tangente de ~10°: quase horizontal/vertical vira exatamente horizontal/vertical
const RAIO_BORRACHA = 12;  // px
const TOLERANCIA_PX = 0.5; // pontos que desviam menos que isso da linha são descartados ao salvar

const pressaoMedia = (lista: PontoTraco[]): number | undefined => {
  const com = lista.filter((p) => p.p !== undefined);
  if (!com.length) return undefined;
  return Math.round((com.reduce((s, p) => s + (p.p ?? 0), 0) / com.length) * 100) / 100;
};

// Um traço já salvo. Memorizado: só é redesenhado se o próprio traço (ou o tamanho da página) mudar.
const Traco = memo(function Traco({ lista, cor, w, h, opMarca }: {
  lista: PontoTraco[]; cor: string; w: number; h: number; opMarca: number;
}) {
  if (!lista.length) return null;
  const marca = lista[0].ink === 'marca';
  const g = lista[0].g ?? 1;
  // Com pressão: cada trecho ganha a própria espessura
  if (!marca && lista[0].p !== undefined) {
    return (
      <g stroke={cor} strokeLinecap="round">
        {lista.map((pt, i) => {
          const ant = lista[i - 1] ?? pt;
          const forca = ((pt.p ?? 0.5) + (ant.p ?? 0.5)) / 2;
          return (
            <line
              key={i}
              x1={ant.x1 * w} y1={ant.y1 * h}
              x2={pt.x1 * w} y2={pt.y1 * h}
              strokeWidth={w * 0.0035 * g * (0.3 + 1.6 * forca)}
            />
          );
        })}
      </g>
    );
  }
  const d = lista.map((p, i) => `${i ? 'L' : 'M'}${p.x1 * w} ${p.y1 * h}`).join(' ');
  return (
    <path
      // o "l0 0" faz um toque simples aparecer como ponto
      d={`${d} l0 0`}
      fill="none"
      stroke={cor}
      strokeWidth={w * (marca ? 0.022 : 0.0035) * g}
      strokeOpacity={marca ? opMarca : 1}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
});

export function CamadaCaneta({ tracos, ferramenta, cor, grossura, endireitar, suavizar, fundoQuestao, cores, opacidadeMarca = 0.45, onNovo, onApagar, onApagados }: Props) {
  const ref = useRef<SVGSVGElement>(null);
  const pontos = useRef<PontoTraco[]>([]);
  const ponteiro = useRef<number | null>(null);
  const tipoPonteiro = useRef(''); // mouse, pen ou touch: quem está desenhando agora
  const amostras = useRef<{ x: number; y: number; p: number; v: number; t: number }[]>([]); // mais nova primeiro
  const apagados = useRef(new Set<string>());
  const apagadosInfo = useRef<TracoApagado[]>([]);
  const ultimoApagador = useRef<P | null>(null);
  // ferramenta realmente em uso neste gesto (a ponta-borracha ou o botão da caneta viram borracha)
  const efetiva = useRef<FerramentaCaneta | null>(null);
  const [atual, setAtual] = useState<PontoTraco[]>([]);
  const [tam, setTam] = useState({ w: 0, h: 0 });
  const sy = fundoQuestao ? tam.w : tam.h; // escala vertical em pixels

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setTam({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const emPx = (lista: PontoTraco[]): P[] => lista.map((p) => ({ x: p.x1 * tam.w, y: p.y1 * sy }));
  const montar = (modelo: PontoTraco, pts: P[], p?: number): PontoTraco[] =>
    pts.map((q) => {
      const x = q.x / tam.w;
      const y = q.y / sy;
      return { ...modelo, x1: x, y1: y, x2: x, y2: y, ...(p !== undefined ? { p } : {}) };
    });

  // Marca-texto: sempre vira linha reta; quase horizontal (até 10°) vira horizontal.
  // Lápis: só ao soltar a caneta (final) e só se o traço já for quase uma reta (também encaixa na vertical)
  // ou quase um retângulo / círculo / elipse. O resto (letras, rabiscos) fica como foi escrito.
  const ajustar = (lista: PontoTraco[], final = false): PontoTraco[] => {
    if (!endireitar || lista.length < 2 || !tam.w) return [...lista];
    const marca = lista[0].ink === 'marca';
    const pMedia = pressaoMedia(lista);
    if (!marca) {
      if (!final) return [...lista];
      const px = emPx(lista);
      if (!ehReta(px)) {
        const forma = reconhecerFechada(px);
        return forma ? montar(lista[0], forma, pMedia) : [...lista];
      }
    }
    let a = lista[0];
    let b = lista[lista.length - 1];
    const dx = (b.x1 - a.x1) * tam.w;
    const dy = (b.y1 - a.y1) * sy;
    const deitado = Math.abs(dy) <= Math.abs(dx) * ENCAIXE;
    const empe = !marca && Math.abs(dx) <= Math.abs(dy) * ENCAIXE;
    if (deitado) {
      const y = lista.reduce((soma, p) => soma + p.y1, 0) / lista.length;
      const xs = lista.map((p) => p.x1);
      a = { ...a, x1: Math.min(...xs), y1: y };
      b = { ...b, x1: Math.max(...xs), y1: y };
    } else if (empe) {
      const x = lista.reduce((soma, p) => soma + p.x1, 0) / lista.length;
      const ys = lista.map((p) => p.y1);
      a = { ...a, x1: x, y1: Math.min(...ys) };
      b = { ...b, x1: x, y1: Math.max(...ys) };
    }
    // a reta toda usa a pressão média (o primeiro ponto costuma ter pressão quase zero)
    return montar(lista[0], [{ x: a.x1 * tam.w, y: a.y1 * sy }, { x: b.x1 * tam.w, y: b.y1 * sy }], pMedia);
  };

  // Antes de salvar: tira pontos que não mudam o desenho e arredonda (menos dados para sincronizar)
  const finalizar = (l: PontoTraco[]): PontoTraco[] => {
    const arred = (v: number) => Math.round(v * 1e5) / 1e5;
    let r = l;
    if (l.length >= 3 && tam.w) r = simplificar(emPx(l), TOLERANCIA_PX).map((i) => l[i]);
    return r.map((p) => ({ ...p, x1: arred(p.x1), y1: arred(p.y1), x2: arred(p.x1), y2: arred(p.y1) }));
  };

  const registrar = ({ clientX, clientY, pointerType, pressure, timeStamp }: {
    clientX: number; clientY: number; pointerType: string; pressure: number; timeStamp: number;
  }) => {
    const r = ref.current!.getBoundingClientRect();
    const alturaRef = fundoQuestao ? r.width : r.height;
    const x = (clientX - r.left) / r.width;
    const y = (clientY - r.top) / alturaRef;

    if (efetiva.current === 'borracha') {
      // testa o caminho da borracha (do ponto anterior até este) contra os segmentos de cada traço,
      // assim um movimento rápido não "pula" por cima do risco
      const agora: P = { x: x * r.width, y: y * alturaRef };
      const origem = ultimoApagador.current ?? agora;
      ultimoApagador.current = agora;
      for (const t of tracos) {
        if (apagados.current.has(t.id) || !t.rects.length) continue;
        const pts = t.rects.map((p) => ({ x: p.x1 * r.width, y: p.y1 * alturaRef }));
        let tocou = false;
        if (pts.length === 1) {
          tocou = distPontoSeg(pts[0], origem, agora) < RAIO_BORRACHA;
        } else {
          for (let i = 1; i < pts.length && !tocou; i++) {
            tocou = distSegSeg(pts[i - 1], pts[i], origem, agora) < RAIO_BORRACHA;
          }
        }
        if (tocou) {
          apagados.current.add(t.id);
          apagadosInfo.current.push({ id: t.id, color: t.color, rects: t.rects });
          onApagar(t.id);
        }
      }
      return;
    }
    const ink = efetiva.current === 'marca' ? 'marca' : 'caneta';
    const ponto: PontoTraco = { x1: x, y1: y, x2: x, y2: y, ink, g: grossura };
    if (pointerType === 'pen') ponto.p = Math.round(pressure * 100) / 100;
    if (suavizar && ink === 'caneta') {
      // velocidade em pixels de tela por milissegundo
      const ant = amostras.current[0];
      const v = ant
        ? Math.hypot(clientX - ant.x, clientY - ant.y) / Math.max(1, timeStamp - ant.t)
        : 0;
      amostras.current.unshift({ x: clientX, y: clientY, p: pressure, v, t: timeStamp });
      let somaV = 0, somaPeso = 0, sx = 0, sY = 0, sp = 0, usadas = 0;
      for (const a of amostras.current) {
        const peso = Math.exp(-(somaV * somaV) / (2 * SIGMA * SIGMA));
        if (peso < 0.01) break;
        somaV += a.v;
        sx += peso * a.x; sY += peso * a.y; sp += peso * a.p;
        somaPeso += peso;
        usadas++;
      }
      amostras.current.length = usadas;
      ponto.x1 = ponto.x2 = (sx / somaPeso - r.left) / r.width;
      ponto.y1 = ponto.y2 = (sY / somaPeso - r.top) / alturaRef;
      if (pointerType === 'pen') ponto.p = Math.round((sp / somaPeso) * 100) / 100;
    }
    pontos.current.push(ponto);
  };

  // Fecha o gesto atual e salva o que foi feito
  const encerrar = () => {
    ponteiro.current = null;
    if (efetiva.current === 'borracha') {
      if (apagadosInfo.current.length) onApagados?.(apagadosInfo.current);
      apagadosInfo.current = [];
      ultimoApagador.current = null;
      efetiva.current = null;
      amostras.current = [];
      setAtual([]);
      return;
    }
    efetiva.current = null;
    // "Finalize o traço": leva a linha até onde a caneta realmente saiu
    const fim = amostras.current[0];
    if (fim && pontos.current.length) {
      const r = ref.current!.getBoundingClientRect();
      const x = (fim.x - r.left) / r.width;
      const y = (fim.y - r.top) / (fundoQuestao ? r.width : r.height);
      pontos.current.push({ ...pontos.current[pontos.current.length - 1], x1: x, y1: y, x2: x, y2: y });
    }
    amostras.current = [];
    if (pontos.current.length) onNovo(finalizar(ajustar(pontos.current, true)));
    pontos.current = [];
    setAtual([]);
  };

  const terminar = (e: React.PointerEvent) => {
    if (e.pointerId === ponteiro.current) encerrar();
  };

  const corDe = (c: string) => cores[c]?.dot ?? '#FFEB3B';

  return (
    <svg
      data-caneta
      ref={ref}
      style={{
        position: 'absolute', inset: 0, width: '100%', height: '100%',
        zIndex: 8, mixBlendMode: fundoQuestao ? 'normal' : 'multiply',
        pointerEvents: ferramenta ? 'auto' : 'none',
        touchAction: ferramenta ? 'none' : 'auto', // impede "voltar página" e rolagem
        cursor: ferramenta === 'borracha' ? 'cell' : 'crosshair',
      }}
      onMouseDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (!ferramenta) return;
        if (ponteiro.current !== null) {
          // um dedo ou a palma encostando não interrompe a caneta nem o mouse
          if (e.pointerType === 'touch') return;
          // novo toque de mouse/caneta com um gesto ainda aberto: o "soltar" se perdeu
          if (tipoPonteiro.current !== 'touch') encerrar();
          else return;
        }
        // ponta-borracha da caneta ou botão lateral: apaga enquanto estiver apertado
        const borrachaDaCaneta =
          e.pointerType === 'pen' && (e.button === 5 || (e.buttons & 32) !== 0 || e.button === 2 || (e.buttons & 2) !== 0);
        if (e.button !== 0 && !borrachaDaCaneta) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        ponteiro.current = e.pointerId;
        tipoPonteiro.current = e.pointerType;
        efetiva.current = borrachaDaCaneta ? 'borracha' : ferramenta;
        pontos.current = [];
        apagados.current.clear();
        apagadosInfo.current = [];
        ultimoApagador.current = null;
        amostras.current = [];
        registrar(e);
        setAtual(ajustar(pontos.current));
      }}
      onPointerMove={(e) => {
        if (e.pointerId !== ponteiro.current) return;
        // nenhum botão apertado / caneta fora da tela: o "soltar" não chegou, então encerra aqui
        if (e.buttons === 0) return encerrar();
        // usa todas as leituras da mesa, não só uma por quadro
        const leituras = e.nativeEvent.getCoalescedEvents?.() ?? [];
        (leituras.length ? leituras : [e.nativeEvent]).forEach(registrar);
        setAtual(ajustar(pontos.current));
      }}
      onPointerUp={terminar}
      onPointerCancel={terminar}
      onLostPointerCapture={terminar}
    >
      {tracos.map((t) => (
        <Traco key={t.id} lista={t.rects} cor={corDe(t.color)} w={tam.w} h={sy} opMarca={opacidadeMarca} />
      ))}
      <Traco lista={atual} cor={corDe(cor)} w={tam.w} h={sy} opMarca={opacidadeMarca} />
    </svg>
  );
}
