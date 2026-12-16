// Camada de desenho à mão livre sobre a página do PDF (mouse, dedo ou caneta).
import { useEffect, useRef, useState } from 'react';

export type FerramentaCaneta = 'caneta' | 'marca' | 'borracha';

// Cada ponto é gravado como um retângulo de área zero (mesmo formato dos grifos).
export interface PontoTraco {
  x1: number; y1: number; x2: number; y2: number;
  ink?: 'caneta' | 'marca';
  g?: number; // grossura escolhida (1 = média)
  p?: number; // pressão (0 a 1), só quando vem de uma caneta
}

interface Props {
  tracos: { id: string; color: string; rects: PontoTraco[] }[];
  ferramenta: FerramentaCaneta | null; // null = só exibe
  cor: string;
  grossura: number;
  cores: Record<string, { dot: string }>;
  onNovo: (pontos: PontoTraco[]) => void;
  onApagar: (id: string) => void;
}

export function CamadaCaneta({ tracos, ferramenta, cor, grossura, cores, onNovo, onApagar }: Props) {
  const ref = useRef<SVGSVGElement>(null);
  const pontos = useRef<PontoTraco[]>([]);
  const ponteiro = useRef<number | null>(null);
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

  const registrar = ({ clientX, clientY, pointerType, pressure }: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const x = (clientX - r.left) / r.width;
    const y = (clientY - r.top) / r.height;

    if (ferramenta === 'borracha') {
      for (const t of tracos) {
        const tocou = t.rects.some(
          (p) => Math.hypot((p.x1 - x) * r.width, (p.y1 - y) * r.height) < 12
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
    pontos.current.push(ponto);
  };

  const terminar = (e: React.PointerEvent) => {
    if (e.pointerId !== ponteiro.current) return;
    ponteiro.current = null;
    if (pontos.current.length) onNovo(pontos.current);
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
                x1={ant.x1 * tam.w} y1={ant.y1 * tam.h}
                x2={pt.x1 * tam.w} y2={pt.y1 * tam.h}
                strokeWidth={tam.w * 0.0035 * g * (0.3 + 1.6 * forca)}
              />
            );
          })}
        </g>
      );
    }
    const d = lista.map((p, i) => `${i ? 'L' : 'M'}${p.x1 * tam.w} ${p.y1 * tam.h}`).join(' ');
    return (
      <path
        key={key}
        // o "l0 0" faz um toque simples aparecer como ponto
        d={`${d} l0 0`}
        fill="none"
        stroke={cores[color]?.dot ?? '#FFEB3B'}
        strokeWidth={tam.w * (marca ? 0.022 : 0.0035) * g}
        strokeOpacity={marca ? 0.45 : 1}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  };

  return (
    <svg
      ref={ref}
      style={{
        position: 'absolute', inset: 0, width: '100%', height: '100%',
        zIndex: 8, mixBlendMode: 'multiply',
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
        registrar(e);
        setAtual([...pontos.current]);
      }}
      onPointerMove={(e) => {
        if (e.pointerId !== ponteiro.current) return;
        registrar(e);
        setAtual([...pontos.current]);
      }}
      onPointerUp={terminar}
      onPointerCancel={terminar}
    >
      {tracos.map((t) => desenhar(t.rects, t.color, t.id))}
      {desenhar(atual, cor, 'atual')}
    </svg>
  );
}
