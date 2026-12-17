// Barra de ferramentas + camada de desenho por cima de uma questão.
// Quem usa o quadro é responsável por salvar e apagar os traços.
import { useEffect, useRef, useState, useSyncExternalStore, type ComponentProps } from 'react';
import { QuestaoCard } from '@/components/QuestaoCard';
import type { CorGrifo } from '@/lib/anotacoes-types';
import { CamadaCaneta, type FerramentaCaneta, type PontoTraco } from '@/components/CamadaCaneta';
import { OpacidadeGrifo } from '@/components/OpacidadeGrifo';
import { PainelCaneta } from '@/components/PainelCaneta';
import { CORES_NEON, useOpacidadeGrifo } from '@/lib/coresGrifo';

const botao = (ativo: boolean) =>
  `rounded-full border border-border px-3 h-9 text-xs font-medium text-foreground ${ativo ? 'bg-primary/30' : 'bg-surface'}`;

// Ferramenta compartilhada entre todas as questões na tela, com um único ouvinte de atalhos
let estado = {
  ferramenta: null as FerramentaCaneta | null,
  cor: 'blue', grossura: 1, endireitar: true, suavizar: true,
};
const ouvintes = new Set<() => void>();
const mudar = (parte: Partial<typeof estado>) => {
  estado = { ...estado, ...parte };
  ouvintes.forEach((avisar) => avisar());
};
const alternar = (f: FerramentaCaneta) => mudar({ ferramenta: estado.ferramenta === f ? null : f });

const aoTeclar = (ev: KeyboardEvent) => {
  if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.repeat) return;
  if ((ev.target as HTMLElement).closest?.('input, textarea, select, [contenteditable="true"]')) return;
  const atalhos: Record<string, FerramentaCaneta> = { c: 'caneta', m: 'marca', e: 'borracha' };
  const escolhida = atalhos[ev.key.toLowerCase()];
  if (!escolhida) return;
  ev.preventDefault();
  ev.stopPropagation(); // senão C e E também marcariam a alternativa
  alternar(escolhida);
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

export function QuestaoComCaneta(props: ComponentProps<typeof QuestaoCard>) {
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
  const area = useRef<HTMLDivElement>(null);
  const moldura = useRef<HTMLDivElement>(null);
  const [disponivel, setDisponivel] = useState(LARGURA);
  const [textoGrande, setTextoGrande] = useState(false);

  // no tema escuro o "preto" vira branco, senão não aparece
  const escuro = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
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

  const telaMenor = disponivel < LARGURA;
  const temDesenho = tracos.length > 0 || ferramenta !== null;
  const ampliado = telaMenor && textoGrande;
  const fixo = temDesenho && !ampliado;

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
    // o banco só conhece as cores dos grifos; a cor real vai dentro dos pontos
    props.onGrifar?.(
      'enunciado',
      ['black', 'preto', 'branco'].includes(cor) ? 'blue' : (cor as CorGrifo),
      '[desenho]',
      pontos.map((p) => ({ ...p, c: cor }))
    );
  };

  return (
    <div>
      <div className="sticky top-0 z-20 mb-3 flex flex-wrap items-center gap-1.5 rounded-xl bg-background/95 py-2">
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
          classeBotao={botao}
        />
        <OpacidadeGrifo
          className={`${botao(false)} inline-flex items-center gap-1.5`}
        />
        {telaMenor && temDesenho && (
          <button type="button" className={botao(textoGrande)}
            onClick={() => { setTextoGrande((v) => !v); mudar({ ferramenta: null }); }}>
            {textoGrande ? 'Mostrar rabiscos' : 'Texto grande'}
          </button>
        )}
      </div>
      <div ref={moldura}>
      <div
        ref={area}
        className="relative"
        style={fixo ? { width: LARGURA, zoom: Math.min(1, disponivel / LARGURA) } : undefined}
      >
        <QuestaoCard {...props} anotacoes={todas.filter((a) => !ehDesenho(a))} />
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
        />}
      </div>
      </div>
    </div>
  );
}
