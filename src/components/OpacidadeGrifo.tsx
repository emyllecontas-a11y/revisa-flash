// src/components/OpacidadeGrifo.tsx
//
// Botão (gota) que abre um mini painel para escolher a opacidade dos grifos
// e do marca-texto. Usado na barra do PDF e na barra das questões.
// A escolha é a mesma em todo o app e fica salva neste aparelho.

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Droplet } from 'lucide-react';
import {
  CORES_NEON,
  OPACIDADE_MAX,
  OPACIDADE_MIN,
  corComOpacidade,
  definirOpacidadeGrifo,
  useOpacidadeGrifo,
} from '@/lib/coresGrifo';

interface Props {
  /** Classes do botão (cada barra tem o seu estilo). */
  className?: string;
  /** Classes do texto "Opacidade" ao lado da gota. */
  rotuloClassName?: string;
  /** Classes do ícone da gota (ex.: para pintar de uma cor). */
  iconeClassName?: string;
}

const LARGURA_PAINEL = 264;
const ALTURA_PAINEL = 200;

export function OpacidadeGrifo({
  className,
  rotuloClassName = '',
  iconeClassName = 'h-4 w-4 sm:h-3.5 sm:w-3.5',
}: Props) {
  const [pos, setPos] = useState<{ x: number; y: number; abaixo: boolean } | null>(null);
  const botaoRef = useRef<HTMLButtonElement | null>(null);
  const painelRef = useRef<HTMLDivElement | null>(null);
  const aberto = pos !== null;

  // Fecha ao clicar fora, apertar Esc ou rolar a página
  useEffect(() => {
    if (!aberto) return;
    const aoClicar = (e: PointerEvent) => {
      const alvo = e.target as Node;
      if (painelRef.current?.contains(alvo) || botaoRef.current?.contains(alvo)) return;
      setPos(null);
    };
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPos(null);
    };
    const aoRolar = (e: Event) => {
      if (painelRef.current?.contains(e.target as Node)) return;
      setPos(null);
    };
    document.addEventListener('pointerdown', aoClicar, true);
    document.addEventListener('keydown', aoTeclar);
    window.addEventListener('scroll', aoRolar, true);
    return () => {
      document.removeEventListener('pointerdown', aoClicar, true);
      document.removeEventListener('keydown', aoTeclar);
      window.removeEventListener('scroll', aoRolar, true);
    };
  }, [aberto]);

  const alternar = () => {
    if (aberto) {
      setPos(null);
      return;
    }
    const botao = botaoRef.current;
    if (!botao) return;
    const r = botao.getBoundingClientRect();
    const x = Math.min(
      Math.max(8, r.left + r.width / 2 - LARGURA_PAINEL / 2),
      Math.max(8, window.innerWidth - LARGURA_PAINEL - 8)
    );
    const abaixo = r.bottom + ALTURA_PAINEL < window.innerHeight;
    setPos({ x, y: abaixo ? r.bottom + 8 : r.top - 8, abaixo });
  };

  return (
    <>
      <button
        ref={botaoRef}
        type="button"
        onClick={alternar}
        aria-expanded={aberto}
        title="Opacidade das cores do grifo e do marca-texto"
        className={className}
      >
        <Droplet className={iconeClassName} />
        <span className={rotuloClassName}>Opacidade</span>
      </button>

      {pos &&
        createPortal(
          <div
            ref={painelRef}
            style={{
              position: 'fixed',
              left: pos.x,
              top: pos.y,
              width: LARGURA_PAINEL,
              transform: pos.abaixo ? 'none' : 'translateY(-100%)',
              zIndex: 10020,
              maxWidth: 'calc(100vw - 16px)',
            }}
          >
            <div className="rounded-xl border border-border bg-surface p-3 text-foreground shadow-2xl">
              <ControleOpacidade />
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

/** Controle deslizante + prévia. Usado no painel do botão de gota e dentro do painel da caneta. */
export function ControleOpacidade() {
  const opacidade = useOpacidadeGrifo();
  const porcento = Math.round(opacidade * 100);

  return (
    <div>
      <div className="flex items-center justify-between text-xs font-semibold">
        <span>Opacidade das cores</span>
        <span>{porcento}%</span>
      </div>

      <input
        type="range"
        min={Math.round(OPACIDADE_MIN * 100)}
        max={Math.round(OPACIDADE_MAX * 100)}
        step={5}
        value={porcento}
        onChange={(e) => definirOpacidadeGrifo(Number(e.target.value) / 100)}
        aria-label="Opacidade das cores"
        className="mt-3 w-full"
        style={{ accentColor: CORES_NEON.green.dot }}
      />

      {/* Prévia: marca-texto sobre texto preto em fundo branco */}
      <div className="mt-3 flex items-center gap-1.5 rounded-lg bg-white p-2">
        {Object.entries(CORES_NEON).map(([chave, cfg]) => (
          <span
            key={chave}
            className="flex-1 rounded px-1 py-0.5 text-center text-[11px] font-semibold text-black"
            style={{
              backgroundColor: corComOpacidade(cfg.dot, opacidade),
              mixBlendMode: 'multiply',
            }}
          >
            Abc
          </span>
        ))}
      </div>

      <p className="mt-2 text-[10px] leading-snug text-foreground/60">
        Vale para o grifo e o marca-texto (questões e PDFs). Fica salvo neste aparelho.
      </p>
    </div>
  );
}
