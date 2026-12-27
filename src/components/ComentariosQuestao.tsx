// src/components/ComentariosQuestao.tsx
//
// Botão de comentários da questão (barra de ferramentas das questões).
//  - Verde: a questão tem comentário (do próprio banco ou de alguma colega).
//  - Cinza: ainda não tem nenhum.
// Abre um painel com o comentário da questão (dá para ler sem responder), os comentários
// das colegas e um campo para publicar o seu. Os comentários valem para TODAS as usuárias.

import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, MessageCircle, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { BotaoComPainel } from '@/components/ControlesQuestao';
import { TextoFormatado } from '@/components/QuestaoCard';
import { useAppUser } from '@/contexts/UserContext';
import {
  LIMITE_TEXTO,
  comentariosEmCache,
  editarComentario,
  excluirComentario,
  listarComentarios,
  publicarComentario,
  type ComentarioQuestao,
} from '@/services/questaoComentariosService';

interface Props {
  /** Chave da questão (ver chaveDaQuestao). Sem chave, o botão fica desativado. */
  chave: string | null;
  /** Comentário oficial da questão (o que já existia no banco), se tiver. */
  comentarioOficial?: string | null;
}

const dataCurta = (iso: string) =>
  new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' });

export function BotaoComentarios({ chave, comentarioOficial }: Props) {
  const { user, userId } = useAppUser();
  const [lista, setLista] = useState<ComentarioQuestao[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [textoEdicao, setTextoEdicao] = useState('');
  const chaveAtual = useRef<string | null>(chave);
  chaveAtual.current = chave;

  const carregar = useCallback(async (k: string) => {
    setCarregando(true);
    setErro(null);
    const r = await listarComentarios(k);
    if (chaveAtual.current !== k) return; // trocou de questão enquanto carregava
    if (r.success) setLista(r.data);
    else {
      setLista([]);
      setErro(r.error);
    }
    setCarregando(false);
  }, []);

  // Ao trocar de questão: limpa o que estava escrito e carrega os comentários da nova
  useEffect(() => {
    setTexto('');
    setEditandoId(null);
    setErro(null);
    if (!chave) {
      setLista([]);
      return;
    }
    const emCache = comentariosEmCache(chave);
    if (emCache) {
      setLista(emCache);
      return;
    }
    setLista([]);
    void carregar(chave);
  }, [chave, carregar]);

  const oficial = (comentarioOficial ?? '').trim();
  const total = lista.length + (oficial ? 1 : 0);
  const temComentario = total > 0;

  const publicar = async () => {
    if (!chave || !userId || enviando) return;
    setEnviando(true);
    setErro(null);
    const r = await publicarComentario({
      chave,
      texto,
      userId,
      nomeLocal: user?.fullName || user?.username || null,
    });
    setEnviando(false);
    if (r.success) {
      setTexto('');
      setLista((l) => [...l, r.data]);
    } else {
      setErro(r.error);
    }
  };

  const salvarEdicao = async () => {
    if (!chave || !editandoId || enviando) return;
    setEnviando(true);
    setErro(null);
    const r = await editarComentario(editandoId, chave, textoEdicao);
    setEnviando(false);
    if (r.success) {
      setLista((l) => l.map((c) => (c.id === r.data.id ? r.data : c)));
      setEditandoId(null);
    } else {
      setErro(r.error);
    }
  };

  const apagar = async (c: ComentarioQuestao) => {
    if (!chave) return;
    if (!window.confirm('Apagar este comentário para todo mundo?')) return;
    setErro(null);
    const r = await excluirComentario(c.id, chave);
    if (r.success) setLista((l) => l.filter((x) => x.id !== c.id));
    else setErro(r.error);
  };

  const rotulo = !chave
    ? 'Comentários indisponíveis para esta questão'
    : temComentario
      ? `Comentários desta questão (${total})`
      : 'Comentários desta questão (nenhum ainda)';

  return (
    <BotaoComPainel
      titulo={rotulo}
      largura={380}
      alturaEstimada={420}
      ativo={temComentario}
      fecharAoRolar={false}
      alturaMax="min(80vh, 600px)"
      botaoConteudo={
        <>
          <MessageCircle
            className={`h-5 w-5 ${temComentario ? 'text-emerald-500' : 'text-foreground/35'}`}
            fill={temComentario ? 'currentColor' : 'none'}
            fillOpacity={temComentario ? 0.18 : 0}
          />
          {total > 0 && <span className="text-[10px] font-bold tabular-nums text-emerald-500">{total}</span>}
        </>
      }
    >
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-foreground/50">
          Comentários {total > 0 && `(${total})`}
        </p>
        <button
          type="button"
          onClick={() => chave && void carregar(chave)}
          disabled={!chave || carregando}
          aria-label="Atualizar comentários"
          title="Atualizar"
          className="grid h-7 w-7 place-items-center rounded-lg text-foreground/50 hover:bg-foreground/5 disabled:opacity-40"
        >
          {carregando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
        </button>
      </div>

      {!chave && (
        <p className="rounded-xl border border-dashed border-border px-3 py-4 text-center text-xs text-foreground/60">
          Não deu para identificar esta questão, então ela não tem comentários.
        </p>
      )}

      {oficial && (
        <div className="mb-2 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-2.5">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-emerald-500">
            Comentário da questão
          </p>
          <div className="max-h-52 overflow-y-auto break-words text-xs leading-relaxed">
            <TextoFormatado texto={oficial} />
          </div>
        </div>
      )}

      {chave && !carregando && lista.length === 0 && !oficial && !erro && (
        <p className="mb-2 rounded-xl border border-dashed border-border px-3 py-4 text-center text-xs text-foreground/60">
          Ninguém comentou ainda. Seja a primeira a explicar esta questão!
        </p>
      )}

      {lista.length > 0 && (
        <ul className="mb-2 space-y-2">
          {lista.map((c) => {
            const meu = c.user_id === userId;
            const editando = editandoId === c.id;
            return (
              <li key={c.id} className="rounded-xl border border-border bg-background/40 p-2.5">
                <div className="mb-1 flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-[11px] font-semibold">
                    {c.autor_nome || 'Colega'}
                    {meu && <span className="ml-1 font-normal text-foreground/50">(você)</span>}
                  </span>
                  <span className="shrink-0 text-[10px] text-foreground/45">
                    {dataCurta(c.created_at)}
                    {c.updated_at !== c.created_at && ' · editado'}
                  </span>
                  {meu && !editando && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setEditandoId(c.id);
                          setTextoEdicao(c.texto);
                        }}
                        aria-label="Editar meu comentário"
                        title="Editar"
                        className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-foreground/50 hover:bg-foreground/5"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void apagar(c)}
                        aria-label="Apagar meu comentário"
                        title="Apagar"
                        className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-foreground/50 hover:bg-rose-500/10 hover:text-rose-500"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </>
                  )}
                </div>
                {editando ? (
                  <div>
                    <textarea
                      value={textoEdicao}
                      onChange={(e) => setTextoEdicao(e.target.value)}
                      maxLength={LIMITE_TEXTO}
                      rows={4}
                      className="w-full resize-y rounded-lg border border-border bg-surface p-2 text-xs outline-none focus:border-primary"
                    />
                    <div className="mt-1.5 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditandoId(null)}
                        className="rounded-lg border border-border px-2.5 py-1 text-[11px] font-semibold hover:bg-foreground/5"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => void salvarEdicao()}
                        disabled={enviando || !textoEdicao.trim()}
                        className="rounded-lg bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground disabled:opacity-50"
                      >
                        Salvar
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="whitespace-pre-wrap break-words text-xs leading-relaxed">{c.texto}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {erro && (
        <p role="alert" className="mb-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-500">
          {erro}
        </p>
      )}

      {chave && (
        <div className="border-t border-border pt-2">
          <textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            maxLength={LIMITE_TEXTO}
            rows={3}
            placeholder="Escreva um comentário para ajudar as colegas (ex.: por que a alternativa X está errada)…"
            className="w-full resize-y rounded-lg border border-border bg-surface p-2 text-xs outline-none placeholder:text-foreground/40 focus:border-primary"
          />
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <span className="text-[10px] text-foreground/50">
              Todas as usuárias veem · {texto.length}/{LIMITE_TEXTO}
            </span>
            <button
              type="button"
              onClick={() => void publicar()}
              disabled={enviando || !texto.trim() || !userId}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[11px] font-semibold text-primary-foreground disabled:opacity-50"
            >
              {enviando && <Loader2 className="h-3 w-3 animate-spin" />}
              Publicar
            </button>
          </div>
        </div>
      )}
    </BotaoComPainel>
  );
}
