// Barra de ferramentas + camada de desenho por cima de uma questão.
// Quem usa o quadro é responsável por salvar e apagar os traços.
import { useEffect, useRef, useState, useSyncExternalStore, type ComponentProps } from 'react';
import { QuestaoCard } from '@/components/QuestaoCard';
import type { CorGrifo } from '@/lib/anotacoes-types';
import { CamadaCaneta, type FerramentaCaneta, type PontoTraco } from '@/components/CamadaCaneta';
import { OpacidadeGrifo } from '@/components/OpacidadeGrifo';
import { PainelCaneta } from '@/components/PainelCaneta';
import { CORES_NEON, useOpacidadeGrifo } from '@/lib/coresGrifo';
import { useTheme } from '@/contexts/ThemeContext';
import { BotaoFavorito, BotaoTema, ControleFonte, ListaFavoritas, botaoIcone } from '@/components/ControlesQuestao';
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
  const area = useRef<HTMLDivElement>(null);
  const moldura = useRef<HTMLDivElement>(null);
  const [disponivel, setDisponivel] = useState(LARGURA);
  const [textoGrande, setTextoGrande] = useState(false);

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
      <div className="sticky top-0 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-border/60 bg-background/95 px-2 py-2 backdrop-blur">
        <BotaoFavorito favorita={favorita} onAlternar={aoFavoritar} desabilitado={!idFav} />
        <ListaFavoritas />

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

        <span className="mx-0.5 hidden h-6 w-px bg-border sm:block" aria-hidden />

        <ControleFonte aoMudar={aoMudarFonte} />
        <BotaoTema />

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
        />}
      </div>
      </div>
    </div>
  );
}
