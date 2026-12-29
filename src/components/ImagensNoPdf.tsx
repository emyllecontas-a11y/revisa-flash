// Imagens coladas sobre a página do PDF: arrastar move, o canto redimensiona, ✕ apaga.
import { useEffect, useRef, useState } from 'react';

export interface RetanguloImagem { x1: number; y1: number; x2: number; y2: number; img: string }

/** Reduz a imagem para não pesar na sincronização. */
async function reduzir(arquivo: File) {
  const bitmap = await createImageBitmap(arquivo);
  const escala = Math.min(1, 900 / bitmap.width);
  const tela = document.createElement('canvas');
  tela.width = bitmap.width * escala;
  tela.height = bitmap.height * escala;
  const ctx = tela.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, tela.width, tela.height);
  ctx.drawImage(bitmap, 0, 0, tela.width, tela.height);
  return { img: tela.toDataURL('image/jpeg', 0.7), proporcao: tela.height / tela.width };
}

/** Botão "Imagem" e Ctrl+V. */
export function BotaoImagemPdf({ onNova, className }: { onNova: (r: RetanguloImagem) => void; className?: string }) {
  const nova = useRef(onNova);
  nova.current = onNova;

  const receber = async (arquivo?: File | null) => {
    if (!arquivo?.type.startsWith('image/')) return;
    const { img, proporcao } = await reduzir(arquivo);
    const pagina = document.querySelector('.react-pdf__Page')?.getBoundingClientRect();
    const largura = 0.4;
    const altura = pagina ? (largura * pagina.width * proporcao) / pagina.height : 0.2;
    nova.current({ x1: 0.3, y1: 0.1, x2: 0.3 + largura, y2: 0.1 + altura, img });
  };

  useEffect(() => {
    const colar = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, [contenteditable="true"]')) return;
      const arquivo = Array.from(e.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'));
      if (!arquivo) return;
      e.preventDefault();
      void receber(arquivo);
    };
    document.addEventListener('paste', colar);
    return () => document.removeEventListener('paste', colar);
  }, []);

  return (
    <label className={`cursor-pointer text-xs font-medium ${className ?? ''}`} title="Adicionar imagem (ou Ctrl+V)">
      Img
      <input type="file" accept="image/*" hidden onChange={(e) => { void receber(e.target.files?.[0]); e.target.value = ''; }} />
    </label>
  );
}

export function ImagemNoPdf({ rect, bloqueada, onMudar, onApagar }: {
  rect: RetanguloImagem;
  /** Verdadeiro com a caneta ligada: dá para escrever por cima. */
  bloqueada: boolean;
  onMudar: (r: RetanguloImagem) => void;
  onApagar: () => void;
}) {
  const [atual, setAtual] = useState(rect);
  const inicio = useRef<{ x: number; y: number; r: RetanguloImagem; canto: boolean; w: number; h: number } | null>(null);
  useEffect(() => setAtual(rect), [rect]);

  const segurar = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    const pagina = e.currentTarget.parentElement!.getBoundingClientRect();
    inicio.current = { x: e.clientX, y: e.clientY, r: atual, canto: !!(e.target as HTMLElement).dataset.canto, w: pagina.width, h: pagina.height };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const mover = (e: React.PointerEvent) => {
    const i = inicio.current;
    if (!i) return;
    const dx = (e.clientX - i.x) / i.w;
    const dy = (e.clientY - i.y) / i.h;
    const largura = i.r.x2 - i.r.x1;
    const altura = i.r.y2 - i.r.y1;
    if (i.canto) {
      const fator = Math.max(0.05, largura + dx) / largura;
      setAtual({ ...i.r, x2: i.r.x1 + largura * fator, y2: i.r.y1 + altura * fator });
    } else {
      setAtual({ ...i.r, x1: i.r.x1 + dx, y1: i.r.y1 + dy, x2: i.r.x2 + dx, y2: i.r.y2 + dy });
    }
  };

  const soltar = () => {
    if (inicio.current && atual !== inicio.current.r) onMudar(atual);
    inicio.current = null;
  };

  const parar = (e: React.SyntheticEvent) => e.stopPropagation();

  return (
    <div
      onPointerDown={segurar}
      onPointerMove={mover}
      onPointerUp={soltar}
      onPointerCancel={soltar}
      onMouseDown={parar}
      onClick={parar}
      className="absolute cursor-move"
      style={{
        left: `${atual.x1 * 100}%`,
        top: `${atual.y1 * 100}%`,
        width: `${(atual.x2 - atual.x1) * 100}%`,
        zIndex: 20,
        touchAction: 'none',
        pointerEvents: bloqueada ? 'none' : 'auto',
      }}
    >
      <img src={atual.img} alt="Imagem adicionada" draggable={false} className="block w-full select-none" />
      {!bloqueada && (
        <>
          <button type="button" aria-label="Apagar imagem" onClick={onApagar} className="absolute -right-2 -top-2 h-6 w-6 rounded-full bg-black/70 text-xs text-white">✕</button>
          <span data-canto="1" className="absolute -bottom-2 -right-2 h-4 w-4 cursor-nwse-resize rounded-full border-2 border-white bg-purple-600" />
        </>
      )}
    </div>
  );
}
