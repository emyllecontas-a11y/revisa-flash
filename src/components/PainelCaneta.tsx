// src/components/PainelCaneta.tsx
//
// Um único botão (ícone de lápis) que abre um painel organizado com tudo da caneta:
// ferramenta, espessura, cor, ajustes (suavizar / endireitar) e opacidade.
// Usado na barra das questões (QuadroCaneta) e na barra do PDF (PdfViewer).

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Eraser, Highlighter, Pencil } from 'lucide-react';
import type { FerramentaCaneta } from '@/components/CamadaCaneta';
import { ControleOpacidade } from '@/components/OpacidadeGrifo';

interface Props {
  ferramenta: FerramentaCaneta | null;
  cor: string;
  grossura: number;
  endireitar: boolean;
  suavizar: boolean;
  /** Cores que aparecem no painel (chave -> nome e cor). */
  cores: Record<string, { label: string; dot: string }>;
  onFerramenta: (f: FerramentaCaneta | null) => void;
  onCor: (cor: string) => void;
  onGrossura: (g: number) => void;
  onEndireitar: (v: boolean) => void;
  onSuavizar: (v: boolean) => void;
  /** Estilo do botão que abre o painel (cada tela tem o seu). */
  classeBotao: (ativo: boolean) => string;
  /** Classes do texto do botão (ex.: esconder no celular). */
  rotuloClassName?: string;
  /** Classes do ícone do botão (ex.: para pintar de uma cor). */
  iconeClassName?: string;
}

const FERRAMENTAS = [
  { chave: 'caneta', nome: 'Lápis', atalho: 'C', Icone: Pencil },
  { chave: 'marca', nome: 'Marca-texto', atalho: 'M', Icone: Highlighter },
  { chave: 'borracha', nome: 'Borracha', atalho: 'E', Icone: Eraser },
] as const;

const ESPESSURAS = [
  { valor: 0.5, nome: 'Fina', altura: 2 },
  { valor: 1, nome: 'Média', altura: 4 },
  { valor: 2, nome: 'Grossa', altura: 7 },
] as const;

const LARGURA_PAINEL = 296;
const ALTURA_PAINEL = 470;

function Titulo({ children }: { children: string }) {
  return (
    <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-foreground/50">
      {children}
    </p>
  );
}

function Interruptor({
  ligado,
  onClick,
  titulo,
  ajuda,
}: {
  ligado: boolean;
  onClick: () => void;
  titulo: string;
  ajuda: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      onClick={onClick}
      className="flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-background/40 px-3 py-2 text-left"
    >
      <span>
        <span className="block text-xs font-semibold">{titulo}</span>
        <span className="block text-[10px] text-foreground/60">{ajuda}</span>
      </span>
      <span
        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
          ligado ? 'bg-primary' : 'bg-foreground/20'
        }`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${
            ligado ? 'left-[18px]' : 'left-0.5'
          }`}
        />
      </span>
    </button>
  );
}

export function PainelCaneta({
  ferramenta,
  cor,
  grossura,
  endireitar,
  suavizar,
  cores,
  onFerramenta,
  onCor,
  onGrossura,
  onEndireitar,
  onSuavizar,
  classeBotao,
  rotuloClassName = '',
  iconeClassName = 'h-4 w-4 sm:h-3.5 sm:w-3.5',
}: Props) {
  const [pos, setPos] = useState<{ x: number; y: number; abaixo: boolean; maxH: number } | null>(null);
  const botaoRef = useRef<HTMLButtonElement | null>(null);
  const painelRef = useRef<HTMLDivElement | null>(null);
  const aberto = pos !== null;

  // Fecha ao clicar fora (inclusive ao começar a desenhar), apertar Esc ou rolar a página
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
      Math.max(8, r.left),
      Math.max(8, window.innerWidth - LARGURA_PAINEL - 8)
    );
    const abaixo = r.bottom + ALTURA_PAINEL < window.innerHeight || r.top < ALTURA_PAINEL;
    const y = abaixo ? r.bottom + 8 : r.top - 8;
    const maxH = Math.max(160, abaixo ? window.innerHeight - y - 8 : y - 8);
    setPos({ x, y, abaixo, maxH });
    // Abrir o painel já liga o lápis (como o botão "Caneta" fazia antes)
    if (ferramenta === null) onFerramenta('caneta');
  };

  const atual = FERRAMENTAS.find((f) => f.chave === ferramenta);
  const IconeAtual = atual?.Icone ?? Pencil;
  const mostraAjustes = ferramenta !== 'borracha';

  return (
    <>
      <button
        ref={botaoRef}
        type="button"
        onClick={alternar}
        aria-expanded={aberto}
        title="Caneta: ferramenta, espessura, cor e ajustes"
        className={`${classeBotao(ferramenta !== null)} inline-flex items-center gap-1.5`}
      >
        <IconeAtual className={iconeClassName} />
        <span className={rotuloClassName}>{atual?.nome ?? 'Caneta'}</span>
        {ferramenta && ferramenta !== 'borracha' && (
          <span
            className="h-3 w-3 rounded-full border border-foreground/30"
            style={{ backgroundColor: cores[cor]?.dot }}
          />
        )}
        <ChevronDown className="h-3 w-3 opacity-60" />
      </button>

      {pos &&
        createPortal(
          <div
            ref={painelRef}
            className="rounded-2xl border border-border bg-surface p-3 text-foreground shadow-2xl"
            style={{
              position: 'fixed',
              left: pos.x,
              top: pos.y,
              width: LARGURA_PAINEL,
              maxWidth: 'calc(100vw - 16px)',
              maxHeight: pos.maxH,
              overflowY: 'auto',
              transform: pos.abaixo ? 'none' : 'translateY(-100%)',
              zIndex: 10020,
            }}
          >
            {/* 1. Ferramenta */}
            <Titulo>Ferramenta</Titulo>
            <div className="grid grid-cols-3 gap-1.5">
              {FERRAMENTAS.map(({ chave, nome, atalho, Icone }) => {
                const ativa = ferramenta === chave;
                return (
                  <button
                    key={chave}
                    type="button"
                    onClick={() => onFerramenta(ativa ? null : chave)}
                    aria-pressed={ativa}
                    title={`Atalho: ${atalho}`}
                    className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-medium transition-colors ${
                      ativa
                        ? 'border-primary bg-primary/20'
                        : 'border-border bg-background/40 hover:bg-foreground/5'
                    }`}
                  >
                    <Icone className="h-5 w-5" />
                    <span>{nome}</span>
                    <span className="text-[9px] text-foreground/50">tecla {atalho}</span>
                  </button>
                );
              })}
            </div>

            {mostraAjustes && (
              <>
                {/* 2. Espessura */}
                <div className="mt-3">
                  <Titulo>Espessura</Titulo>
                  <div className="grid grid-cols-3 gap-1.5">
                    {ESPESSURAS.map(({ valor, nome, altura }) => {
                      const ativa = grossura === valor;
                      return (
                        <button
                          key={valor}
                          type="button"
                          onClick={() => onGrossura(valor)}
                          aria-pressed={ativa}
                          className={`flex items-center justify-center gap-2 rounded-xl border px-2 py-2 text-xs font-medium transition-colors ${
                            ativa
                              ? 'border-primary bg-primary/20'
                              : 'border-border bg-background/40 hover:bg-foreground/5'
                          }`}
                        >
                          <span
                            className="block w-5 rounded-full bg-current"
                            style={{ height: altura }}
                          />
                          {nome}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Cor */}
                <div className="mt-3">
                  <Titulo>Cor</Titulo>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(cores).map(([chave, c]) => (
                      <button
                        key={chave}
                        type="button"
                        title={c.label}
                        aria-label={c.label}
                        aria-pressed={cor === chave}
                        onClick={() => onCor(chave)}
                        className={`h-8 w-8 rounded-full border-2 transition-transform active:scale-95 ${
                          cor === chave
                            ? 'border-primary ring-2 ring-primary/40'
                            : 'border-foreground/25'
                        }`}
                        style={{ backgroundColor: c.dot }}
                      />
                    ))}
                  </div>
                </div>

                {/* 4. Ajustes */}
                <div className="mt-3 space-y-1.5">
                  <Titulo>Ajustes</Titulo>
                  <Interruptor
                    ligado={suavizar}
                    onClick={() => onSuavizar(!suavizar)}
                    titulo="Suavizar"
                    ajuda="Tira a tremida do traço"
                  />
                  <Interruptor
                    ligado={endireitar}
                    onClick={() => onEndireitar(!endireitar)}
                    titulo="Endireitar"
                    ajuda="Deixa as linhas retas"
                  />
                </div>
              </>
            )}

            {/* 5. Opacidade (grifo e marca-texto) */}
            <div className="mt-3 border-t border-border pt-3">
              <ControleOpacidade />
            </div>

            {ferramenta && (
              <button
                type="button"
                onClick={() => {
                  onFerramenta(null);
                  setPos(null);
                }}
                className="mt-3 w-full rounded-xl border border-border py-2 text-xs font-semibold hover:bg-foreground/5"
              >
                Terminar de desenhar
              </button>
            )}
          </div>,
          document.body
        )}
    </>
  );
}
