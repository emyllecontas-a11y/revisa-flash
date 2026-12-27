// src/components/ControlesQuestao.tsx
//
// Botões da barra de ferramentas das questões (QuadroCaneta):
//  - trocar tema (claro / escuro)
//  - tamanho da letra (diminuir / padrão / aumentar)
//  - favoritar a questão
//  - lista das questões favoritas
//
// Tudo fica salvo neste aparelho (ver lib/preferenciasQuestao.ts).

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Library, Maximize, Minimize, Minimize2, Moon, Star, Sun, Trash2, Type, ZoomIn, ZoomOut } from 'lucide-react';
import { useTheme } from '@/contexts/ThemeContext';
import { QuestaoDetalheModal } from '@/components/QuestaoDetalheModal';
import { buscarQuestaoLocal, type QuestaoCompleta } from '@/services/questaoLocalService';
import { textoSimples } from '@/lib/textoHtml';
import { alternarModoFoco, useModoFoco } from '@/lib/modoFoco';
import {
  ESCALA_MAX,
  ESCALA_MIN,
  ESCALA_PADRAO,
  aumentarFonte,
  diminuirFonte,
  removerFavorita,
  restaurarFonte,
  useEscalaFonte,
  useFavoritas,
} from '@/lib/preferenciasQuestao';

/** Visual base dos botões quadradinhos só com ícone (estilo da barra colorida). */
export const botaoIcone = (ativo = false) =>
  `relative inline-flex h-10 min-w-10 items-center justify-center gap-1 rounded-xl border px-2.5 transition-colors active:scale-95 ${
    ativo
      ? 'border-primary/60 bg-primary/20'
      : 'border-border bg-surface hover:bg-surface-2'
  }`;

/* ------------------------------------------------------------
 * Popover simples ancorado no botão (fecha ao clicar fora / Esc / rolar)
 * ------------------------------------------------------------ */
export function BotaoComPainel({
  titulo,
  largura,
  alturaEstimada,
  ativo,
  botaoConteudo,
  children,
  fecharAoRolar = true,
  alturaMax = 'min(70vh, 460px)',
}: {
  titulo: string;
  largura: number;
  alturaEstimada: number;
  ativo?: boolean;
  botaoConteudo: ReactNode;
  children: ReactNode;
  /** false em painéis com campo de texto: o teclado do celular rola a página e fecharia o painel. */
  fecharAoRolar?: boolean;
  alturaMax?: string;
}) {
  const [pos, setPos] = useState<{ x: number; y: number; abaixo: boolean } | null>(null);
  const botaoRef = useRef<HTMLButtonElement | null>(null);
  const painelRef = useRef<HTMLDivElement | null>(null);
  const aberto = pos !== null;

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
    if (fecharAoRolar) window.addEventListener('scroll', aoRolar, true);
    return () => {
      document.removeEventListener('pointerdown', aoClicar, true);
      document.removeEventListener('keydown', aoTeclar);
      if (fecharAoRolar) window.removeEventListener('scroll', aoRolar, true);
    };
  }, [aberto, fecharAoRolar]);

  const alternar = () => {
    if (aberto) {
      setPos(null);
      return;
    }
    const botao = botaoRef.current;
    if (!botao) return;
    const r = botao.getBoundingClientRect();
    const x = Math.min(
      Math.max(8, r.left + r.width / 2 - largura / 2),
      Math.max(8, window.innerWidth - largura - 8)
    );
    const abaixo = r.bottom + alturaEstimada < window.innerHeight || r.top < alturaEstimada;
    setPos({ x, y: abaixo ? r.bottom + 8 : r.top - 8, abaixo });
  };

  return (
    <>
      <button
        ref={botaoRef}
        type="button"
        onClick={alternar}
        aria-expanded={aberto}
        aria-label={titulo}
        title={titulo}
        className={botaoIcone(ativo || aberto)}
      >
        {botaoConteudo}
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
              width: largura,
              maxWidth: 'calc(100vw - 16px)',
              maxHeight: alturaMax,
              overflowY: 'auto',
              transform: pos.abaixo ? 'none' : 'translateY(-100%)',
              zIndex: 10020,
            }}
          >
            {children}
          </div>,
          document.body
        )}
    </>
  );
}

/* ------------------------------------------------------------
 * Tema claro / escuro
 * ------------------------------------------------------------ */
export function BotaoTema() {
  const { theme, toggleTheme } = useTheme();
  const escuro = theme === 'escuro';
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={escuro ? 'Mudar para o tema claro' : 'Mudar para o tema escuro'}
      title={escuro ? 'Tema claro' : 'Tema escuro'}
      className={botaoIcone()}
    >
      {escuro ? (
        <Sun className="h-5 w-5 text-amber-400" />
      ) : (
        <Moon className="h-5 w-5 text-indigo-500" />
      )}
    </button>
  );
}

/* ------------------------------------------------------------
 * Tela cheia (modo foco): só a questão, sem menu nem barras do app
 * ------------------------------------------------------------ */
export function BotaoTelaCheia() {
  const foco = useModoFoco();
  const rotulo = foco ? 'Sair da tela cheia (T)' : 'Tela cheia: só a questão (T)';
  return (
    <button
      type="button"
      onClick={alternarModoFoco}
      aria-pressed={foco}
      aria-label={rotulo}
      title={rotulo}
      className={botaoIcone(foco)}
    >
      {foco ? <Minimize className="h-5 w-5 text-orange-500" /> : <Maximize className="h-5 w-5 text-orange-500" />}
    </button>
  );
}

/* ------------------------------------------------------------
 * Tamanho da letra
 * ------------------------------------------------------------ */
export function ControleFonte({ aoMudar }: { aoMudar?: () => void }) {
  const escala = useEscalaFonte();
  const porcento = Math.round(escala * 100);
  const noMinimo = escala <= ESCALA_MIN + 0.001;
  const noMaximo = escala >= ESCALA_MAX - 0.001;
  const alterado = Math.abs(escala - ESCALA_PADRAO) > 0.001;

  const agir = (acao: () => void) => () => {
    aoMudar?.();
    acao();
  };

  const btn =
    'grid h-10 w-10 place-items-center rounded-xl border border-border bg-background/40 transition-colors hover:bg-foreground/5 active:scale-95 disabled:cursor-not-allowed disabled:opacity-30';

  return (
    <BotaoComPainel
      titulo="Tamanho da letra"
      largura={240}
      alturaEstimada={170}
      ativo={alterado}
      botaoConteudo={
        <>
          <Type className="h-5 w-5 text-blue-500" />
          {alterado && <span className="text-[10px] font-bold tabular-nums text-blue-500">{porcento}%</span>}
        </>
      }
    >
      <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-foreground/50">
        Tamanho da letra
      </p>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          className={btn}
          onClick={agir(diminuirFonte)}
          disabled={noMinimo}
          aria-label="Diminuir a letra"
          title="Diminuir"
        >
          <ZoomOut className="h-4 w-4 text-sky-500" />
        </button>
        <span className="min-w-[3.5rem] text-center text-lg font-bold tabular-nums">{porcento}%</span>
        <button
          type="button"
          className={btn}
          onClick={agir(aumentarFonte)}
          disabled={noMaximo}
          aria-label="Aumentar a letra"
          title="Aumentar"
        >
          <ZoomIn className="h-4 w-4 text-emerald-500" />
        </button>
        <button
          type="button"
          className={btn}
          onClick={agir(restaurarFonte)}
          disabled={!alterado}
          aria-label="Voltar ao tamanho padrão"
          title="Padrão (100%)"
        >
          <Minimize2 className="h-4 w-4 text-violet-500" />
        </button>
      </div>
      <p className="mt-2.5 text-[10px] leading-snug text-foreground/60">
        Vale para todas as questões e fica salvo neste aparelho. Para desenhar com a caneta a letra
        volta ao padrão, assim os rabiscos ficam no lugar certo.
      </p>
    </BotaoComPainel>
  );
}

/* ------------------------------------------------------------
 * Favoritar a questão atual
 * ------------------------------------------------------------ */
export function BotaoFavorito({
  favorita,
  onAlternar,
  desabilitado,
}: {
  favorita: boolean;
  onAlternar: () => void;
  desabilitado?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onAlternar}
      disabled={desabilitado}
      aria-pressed={favorita}
      aria-label={favorita ? 'Remover dos favoritos' : 'Favoritar esta questão'}
      title={favorita ? 'Remover dos favoritos' : 'Favoritar esta questão'}
      className={`${botaoIcone(favorita)} disabled:cursor-not-allowed disabled:opacity-40`}
    >
      <Star
        className={`h-5 w-5 text-yellow-400 transition-transform ${favorita ? 'scale-110 fill-yellow-400' : ''}`}
      />
    </button>
  );
}

/* ------------------------------------------------------------
 * Lista das favoritas
 * ------------------------------------------------------------ */
export function ListaFavoritas() {
  const favoritas = useFavoritas();
  const [aberta, setAberta] = useState<{ questao: QuestaoCompleta | null; carregando: boolean } | null>(null);
  const pedido = useRef(0);

  const abrir = async (idFavorita: string) => {
    const [origem, ...resto] = idFavorita.split(':');
    const id = origem === 'banco' || origem === 'lista' || origem === 'caderno' ? resto.join(':') : null;
    const meu = ++pedido.current;
    setAberta({ questao: null, carregando: true });
    const questao = id ? await buscarQuestaoLocal(id) : null;
    if (meu === pedido.current) setAberta({ questao, carregando: false });
  };
  const fechar = () => { pedido.current++; setAberta(null); };

  return (
    <>
    <BotaoComPainel
      titulo="Minhas questões favoritas"
      largura={340}
      alturaEstimada={360}
      botaoConteudo={
        <>
          <Library className="h-5 w-5 text-teal-500" />
          {favoritas.length > 0 && (
            <span className="text-[10px] font-bold tabular-nums text-teal-500">{favoritas.length}</span>
          )}
        </>
      }
    >
      <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-foreground/50">
        Minhas favoritas {favoritas.length > 0 && `(${favoritas.length})`}
      </p>

      {favoritas.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-3 py-5 text-center text-xs text-foreground/60">
          Nenhuma ainda. Toque na estrela <Star className="inline h-3 w-3 text-yellow-400" /> ao lado
          para guardar as questões que achar interessantes.
        </p>
      ) : (
        <ul className="space-y-2">
          {favoritas.map((f) => {
            const meta = [f.instituicao, f.area, f.ano].filter((x) => x !== null && x !== undefined && x !== '');
            return (
              <li
                key={f.id}
                className="flex items-start gap-2 rounded-xl border border-border bg-background/40 p-2.5"
              >
                <Star className="mt-0.5 h-4 w-4 shrink-0 fill-yellow-400 text-yellow-400" />
                <button type="button" onClick={() => void abrir(f.id)} className="min-w-0 flex-1 text-left" title="Abrir a questão">
                  {meta.length > 0 && (
                    <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-foreground/50">
                      {meta.join(' · ')}
                    </p>
                  )}
                  <p className="line-clamp-3 break-words text-xs leading-snug">{textoSimples(f.resumo) || 'Questão sem texto'}</p>
                  <span className="mt-1 block text-[10px] font-semibold text-primary">Abrir questão</span>
                </button>
                <button
                  type="button"
                  onClick={() => removerFavorita(f.id)}
                  aria-label="Remover dos favoritos"
                  title="Remover"
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-foreground/50 hover:bg-rose-500/10 hover:text-rose-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <p className="mt-2.5 text-[10px] leading-snug text-foreground/60">Ficam salvas neste aparelho.</p>
    </BotaoComPainel>
    {aberta && (
      <QuestaoDetalheModal
        titulo="Questão favorita"
        questao={aberta.questao}
        carregando={aberta.carregando}
        revelarDeInicio={false}
        onClose={fechar}
      >
        {!aberta.carregando && !aberta.questao && (
          <p className="rounded-2xl border border-border bg-surface p-5 text-center text-sm text-foreground/70">
            Não encontrei a questão completa neste aparelho (ela pode ter sido apagada, ou ser de um simulado).
          </p>
        )}
      </QuestaoDetalheModal>
    )}
    </>
  );
}
