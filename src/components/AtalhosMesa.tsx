// src/components/AtalhosMesa.tsx
//
// Painel "Botões da mesa": a pessoa grava qual tecla cada botão da caneta manda.
//   Botão 1: um toque = lápis (de novo desliga), dois toques rápidos = marca-texto
//   Botão 2: borracha (aperta de novo para voltar à ferramenta de antes)
// As teclas valem para qualquer teclado, não só para a mesa.

import { useEffect, useState } from 'react';
import { Keyboard } from 'lucide-react';
import { BotaoComPainel } from '@/components/ControlesQuestao';
import {
  ATALHOS_PADRAO,
  JANELA_MAX,
  JANELA_MIN,
  comboDoEvento,
  definirGravandoAtalho,
  nomeDoCombo,
  restaurarAtalhosMesa,
  salvarAtalhosMesa,
  useAtalhosMesa,
} from '@/lib/atalhosMesa';

type Alvo = 'botao1' | 'botao2';

function LinhaBotao({
  titulo,
  descricao,
  combo,
  gravando,
  onGravar,
}: {
  titulo: string;
  descricao: string;
  combo: string;
  gravando: boolean;
  onGravar: () => void;
}) {
  return (
    <div className="rounded-xl border border-border bg-background/40 p-2.5">
      <p className="text-xs font-semibold">{titulo}</p>
      <p className="mb-2 text-[10px] leading-snug text-foreground/60">{descricao}</p>
      <div className="flex items-center gap-2">
        <span
          className={`flex-1 rounded-lg border px-2.5 py-1.5 text-center text-xs font-bold tabular-nums ${
            gravando ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-surface'
          }`}
        >
          {gravando ? 'Aperte o botão da caneta agora…' : nomeDoCombo(combo)}
        </span>
        <button
          type="button"
          onClick={onGravar}
          className="shrink-0 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-[11px] font-semibold hover:bg-foreground/5"
        >
          {gravando ? 'Cancelar' : 'Gravar'}
        </button>
      </div>
    </div>
  );
}

export function BotaoAtalhosMesa() {
  const atalhos = useAtalhosMesa();
  const [gravando, setGravando] = useState<Alvo | null>(null);

  // Enquanto grava, pega a próxima tecla apertada (e segura os outros atalhos)
  useEffect(() => {
    if (!gravando) return;
    definirGravandoAtalho(true);
    const aoTeclar = (ev: KeyboardEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
      const combo = comboDoEvento(ev);
      if (!combo) return; // só apertou Ctrl/Shift/Alt: espera a tecla de verdade
      if (combo === 'escape') {
        setGravando(null);
        return;
      }
      salvarAtalhosMesa({ [gravando]: combo });
      setGravando(null);
    };
    window.addEventListener('keydown', aoTeclar, true);
    return () => {
      window.removeEventListener('keydown', aoTeclar, true);
      definirGravandoAtalho(false);
    };
  }, [gravando]);

  const alterado =
    atalhos.botao1 !== ATALHOS_PADRAO.botao1 ||
    atalhos.botao2 !== ATALHOS_PADRAO.botao2 ||
    atalhos.janelaMs !== ATALHOS_PADRAO.janelaMs;

  return (
    <BotaoComPainel
      titulo="Botões da mesa digitalizadora"
      largura={320}
      alturaEstimada={420}
      ativo={alterado}
      fecharAoRolar={false}
      alturaMax="min(80vh, 560px)"
      botaoConteudo={<Keyboard className="h-5 w-5 text-pink-500" />}
    >
      <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-foreground/50">
        Botões da mesa
      </p>
      <div className="space-y-2">
        <LinhaBotao
          titulo="Botão 1 · lápis e marca-texto"
          descricao="Um toque escolhe o lápis (com o lápis ligado, desliga). Dois toques rápidos escolhem o marca-texto."
          combo={atalhos.botao1}
          gravando={gravando === 'botao1'}
          onGravar={() => setGravando(gravando === 'botao1' ? null : 'botao1')}
        />
        <LinhaBotao
          titulo="Botão 2 · borracha"
          descricao="Liga a borracha. Apertando de novo, volta para a ferramenta de antes."
          combo={atalhos.botao2}
          gravando={gravando === 'botao2'}
          onGravar={() => setGravando(gravando === 'botao2' ? null : 'botao2')}
        />

        <div className="rounded-xl border border-border bg-background/40 p-2.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold">Tempo do duplo toque</p>
            <span className="text-xs font-bold tabular-nums">{atalhos.janelaMs} ms</span>
          </div>
          <input
            type="range"
            min={JANELA_MIN}
            max={JANELA_MAX}
            step={50}
            value={atalhos.janelaMs}
            onChange={(e) => salvarAtalhosMesa({ janelaMs: parseInt(e.target.value, 10) })}
            className="mt-2 w-full accent-[var(--primary)]"
            aria-label="Tempo do duplo toque em milissegundos"
          />
          <p className="mt-1 text-[10px] leading-snug text-foreground/60">
            Menor = precisa tocar mais rápido. Aumente se o duplo toque não estiver pegando.
          </p>
        </div>
      </div>

      <p className="mt-2.5 text-[10px] leading-snug text-foreground/60">
        Já vem pronto: no programa da mesa (ex.: Wacom), deixe o botão 1 mandando a tecla C e o
        botão 2 mandando a tecla E. Se preferir outras teclas, toque em “Gravar” e aperte o botão da
        caneta: o app aprende qual tecla ele envia. Fica salvo na sua conta e vale em todos os
        aparelhos. Também funcionam as teclas M (marca-texto) e X (borracha).
      </p>

      {alterado && (
        <button
          type="button"
          onClick={restaurarAtalhosMesa}
          className="mt-2 w-full rounded-xl border border-border py-1.5 text-[11px] font-semibold hover:bg-foreground/5"
        >
          Voltar ao padrão (C e E)
        </button>
      )}
    </BotaoComPainel>
  );
}
