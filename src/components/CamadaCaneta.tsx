// Camada de desenho à mão livre sobre a página do PDF (mouse, dedo ou caneta).
import { useEffect, useRef, useState } from 'react';

export type FerramentaCaneta = 'caneta' | 'marca' | 'borracha';

// Cada ponto é gravado como um retângulo de área zero (mesmo formato dos grifos).
export interface PontoTraco {
  x1: number; y1: number; x2: number; y2: number;
  ink?: 'caneta' | 'marca';
  c?: string; // cor real do traço (nos desenhos de questões)
  g?: number; // grossura escolhida (1 = média)
  p?: number; // pressão (0 a 1), só quando vem de uma caneta
}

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
}

// Estabilização igual à do Xournal++: "pesos gaussianos baseados em velocidade", sem pré-processador
const SIGMA = 0.7;

// Endireitar o lápis: só vira reta se o traço já for "quase uma reta" (senão estragaria a letra)
const RETA_MIN_PX = 60;      // traço mais curto que isso nunca é endireitado (letras, sinais de + e -)
const RETA_DESVIO = 0.08;    // quanto o traço pode "embarrigar" em relação ao comprimento (8%)
const ENCAIXE = 0.18;        // tangente de ~10°: quase horizontal/vertical vira exatamente horizontal/vertical

export function CamadaCaneta({ tracos, ferramenta, cor, grossura, endireitar, suavizar, fundoQuestao, cores, opacidadeMarca = 0.45, onNovo, onApagar }: Props) {
  const ref = useRef<SVGSVGElement>(null);
  const pontos = useRef<PontoTraco[]>([]);
  const ponteiro = useRef<number | null>(null);
  const amostras = useRef<{ x: number; y: number; p: number; v: number; t: number }[]>([]); // mais nova primeiro
  const apagados = useRef(new Set<string>());
  const [atual, setAtual] = useState<PontoTraco[]>([]);
  const [tam, setTam] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setTam({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // O traço já é quase uma reta? (comprimento mínimo + desvio máximo em relação à corda)
  const ehReta = (lista: PontoTraco[]): boolean => {
    const sy = fundoQuestao ? tam.w : tam.h;
    const pts = lista.map((p) => ({ x: p.x1 * tam.w, y: p.y1 * sy }));
    const a = pts[0];
    const b = pts[pts.length - 1];
    const corda = Math.hypot(b.x - a.x, b.y - a.y);
    if (corda < RETA_MIN_PX) return false;
    let desvio = 0;
    for (const p of pts) {
      // distância do ponto até a reta que liga o início ao fim
      const d = Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / corda;
      if (d > desvio) desvio = d;
    }
    return desvio <= corda * RETA_DESVIO;
  };

  // Transforma o traço em linha reta; quase horizontal (até 10°) vira horizontal.
  // Marca-texto: sempre (como antes). Lápis: só ao soltar a caneta e só se o traço já for quase reto;
  // quase vertical também vira vertical.
  const ajustar = (lista: PontoTraco[], final = false): PontoTraco[] => {
    if (!endireitar || lista.length < 2) return [...lista];
    const marca = lista[0].ink === 'marca';
    if (!marca && !(final && ehReta(lista))) return [...lista];
    const sy = fundoQuestao ? tam.w : tam.h;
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
    const comPressao = lista.filter((p) => p.p !== undefined);
    const pMedia = comPressao.length
      ? Math.round((comPressao.reduce((s, p) => s + (p.p ?? 0), 0) / comPressao.length) * 100) / 100
      : undefined;
    // pontos intermediários para a borracha continuar pegando o meio da linha
    const n = Math.max(1, Math.ceil(Math.hypot((b.x1 - a.x1) * tam.w, (b.y1 - a.y1) * sy) / 6));
    return Array.from({ length: n + 1 }, (_, i) => {
      const x = a.x1 + ((b.x1 - a.x1) * i) / n;
      const y = a.y1 + ((b.y1 - a.y1) * i) / n;
      return { ...lista[0], x1: x, y1: y, x2: x, y2: y, ...(pMedia !== undefined ? { p: pMedia } : {}) };
    });
  };

  const registrar = ({ clientX, clientY, pointerType, pressure, timeStamp }: {
    clientX: number; clientY: number; pointerType: string; pressure: number; timeStamp: number;
  }) => {
    const r = ref.current!.getBoundingClientRect();
    const x = (clientX - r.left) / r.width;
    const y = (clientY - r.top) / (fundoQuestao ? r.width : r.height);

    if (ferramenta === 'borracha') {
      for (const t of tracos) {
        const tocou = t.rects.some(
          (p) => Math.hypot((p.x1 - x) * r.width, (p.y1 - y) * (fundoQuestao ? r.width : r.height)) < 12
        );
        if (tocou && !apagados.current.has(t.id)) {
          apagados.current.add(t.id);
          onApagar(t.id);
        }
      }
      return;
    }
    const ink = ferramenta === 'marca' ? 'marca' : 'caneta';
    const ponto: PontoTraco = { x1: x, y1: y, x2: x, y2: y, ink, g: grossura };
    if (pointerType === 'pen') ponto.p = Math.round(pressure * 100) / 100;
    if (suavizar && ink === 'caneta') {
      // velocidade em pixels de tela por milissegundo
      const ant = amostras.current[0];
      const v = ant
        ? Math.hypot(clientX - ant.x, clientY - ant.y) / Math.max(1, timeStamp - ant.t)
        : 0;
      amostras.current.unshift({ x: clientX, y: clientY, p: pressure, v, t: timeStamp });
      let somaV = 0, somaPeso = 0, sx = 0, sy = 0, sp = 0, usadas = 0;
      for (const a of amostras.current) {
        const peso = Math.exp(-(somaV * somaV) / (2 * SIGMA * SIGMA));
        if (peso < 0.01) break;
        somaV += a.v;
        sx += peso * a.x; sy += peso * a.y; sp += peso * a.p;
        somaPeso += peso;
        usadas++;
      }
      amostras.current.length = usadas;
      ponto.x1 = ponto.x2 = (sx / somaPeso - r.left) / r.width;
      ponto.y1 = ponto.y2 = (sy / somaPeso - r.top) / (fundoQuestao ? r.width : r.height);
      if (pointerType === 'pen') ponto.p = Math.round((sp / somaPeso) * 100) / 100;
    }
    pontos.current.push(ponto);
  };

  const terminar = (e: React.PointerEvent) => {
    if (e.pointerId !== ponteiro.current) return;
    ponteiro.current = null;
    // "Finalize o traço": leva a linha até onde a caneta realmente saiu
    const fim = amostras.current[0];
    if (fim && pontos.current.length) {
      const r = ref.current!.getBoundingClientRect();
      const x = (fim.x - r.left) / r.width;
      const y = (fim.y - r.top) / (fundoQuestao ? r.width : r.height);
      pontos.current.push({ ...pontos.current[pontos.current.length - 1], x1: x, y1: y, x2: x, y2: y });
    }
    amostras.current = [];
    if (pontos.current.length) onNovo(ajustar(pontos.current, true));
    pontos.current = [];
    setAtual([]);
  };

  const desenhar = (lista: PontoTraco[], color: string, key: string) => {
    if (!lista.length) return null;
    const marca = lista[0].ink === 'marca';
    const g = lista[0].g ?? 1;
    // Com pressão: cada trecho ganha a própria espessura
    if (!marca && lista[0].p !== undefined) {
      return (
        <g key={key} stroke={cores[color]?.dot ?? '#FFEB3B'} strokeLinecap="round">
          {lista.map((pt, i) => {
            const ant = lista[i - 1] ?? pt;
            const forca = ((pt.p ?? 0.5) + (ant.p ?? 0.5)) / 2;
            return (
              <line
                key={i}
                x1={ant.x1 * tam.w} y1={ant.y1 * (fundoQuestao ? tam.w : tam.h)}
                x2={pt.x1 * tam.w} y2={pt.y1 * (fundoQuestao ? tam.w : tam.h)}
                strokeWidth={tam.w * 0.0035 * g * (0.3 + 1.6 * forca)}
              />
            );
          })}
        </g>
      );
    }
    const d = lista.map((p, i) => `${i ? 'L' : 'M'}${p.x1 * tam.w} ${p.y1 * (fundoQuestao ? tam.w : tam.h)}`).join(' ');
    return (
      <path
        key={key}
        // o "l0 0" faz um toque simples aparecer como ponto
        d={`${d} l0 0`}
        fill="none"
        stroke={cores[color]?.dot ?? '#FFEB3B'}
        strokeWidth={tam.w * (marca ? 0.022 : 0.0035) * g}
        strokeOpacity={marca ? opacidadeMarca : 1}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  };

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
        if (!ferramenta || ponteiro.current !== null || e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        ponteiro.current = e.pointerId;
        pontos.current = [];
        apagados.current.clear();
        amostras.current = [];
        registrar(e);
        setAtual(ajustar(pontos.current));
      }}
      onPointerMove={(e) => {
        if (e.pointerId !== ponteiro.current) return;
        // usa todas as leituras da mesa, não só uma por quadro
        const leituras = e.nativeEvent.getCoalescedEvents?.() ?? [];
        (leituras.length ? leituras : [e.nativeEvent]).forEach(registrar);
        setAtual(ajustar(pontos.current));
      }}
      onPointerUp={terminar}
      onPointerCancel={terminar}
    >
      {tracos.map((t) => desenhar(t.rects, t.color, t.id))}
      {desenhar(atual, cor, 'atual')}
    </svg>
  );
}
