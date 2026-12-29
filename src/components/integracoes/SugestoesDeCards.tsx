// Ficha: até 3 sugestões de card, só por clique. "Criar" abre o formulário que já existe.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LoaderCircle, Sparkles } from 'lucide-react';
import { CriarFlashcardAulaModal } from '@/components/CriarFlashcardAulaModal';
import { useIaDasNotas } from '@/components/cerebro/conexoes/useIaDasNotas';
import { Button } from '@/components/ui/button';
import { useFlashcardContext } from '@/contexts/FlashcardContext';
import { cardParecido } from '@/lib/integracoes/semelhanca';
import { gerarChaveConceito } from '@/lib/zettel/conceitos';
import { textoSimples } from '@/lib/textoHtml';
import type { ErroConectar } from '@/services/ia/sugestao';
import { PROVEDORES_DE_CARDS, lerAceiteCards } from '@/services/integracoes/consentimentoCards';
import { buscarSugestoes, descartarSugestao, type CardSugerido } from '@/services/integracoes/sugerirCardsIa';
import type { StudyNote } from '@/services/notas/tipos';
import { emPausa, lerAceite, pausarAteAmanha } from '@/services/zettel/consentimento';
import { useAceiteCards } from './ConsentimentoCards';

const PAUSA = '_cards';
const SEM_COTA = 'O limite de hoje acabou. Nada foi cobrado. Tente amanhã.';

const MENSAGENS: Record<ErroConectar, string> = {
  desligada: 'A IA está desligada.',
  consentimento: 'Ligue as chaves de IA em Configurações.',
  limite_diario: SEM_COTA,
  limite_complementos: SEM_COTA,
  limite_cards: 'Você já pediu 20 sugestões hoje. Nada foi cobrado.',
  muitas: 'Muitos pedidos seguidos. Espere um minuto.',
  sem_internet: 'Sem internet. Suas anotações continuam salvas.',
  erro: 'A IA não respondeu direito. Nada foi alterado.',
};

interface Props {
  userId: string;
  nota: StudyNote;
  textoNaoSalvo: boolean;
  conceito: string;
  subBaralho: string;
  disciplina?: string;
}

export function SugestoesDeCards({ userId, nota, textoNaoSalvo, conceito, subBaralho, disciplina }: Props) {
  const { servidor, aceitos } = useIaDasNotas(userId);
  const chaveCards = useAceiteCards(userId);
  const { getAllFlashcards } = useFlashcardContext();
  const [buscando, setBuscando] = useState(false);
  const [aviso, setAviso] = useState('');
  // Guarda o texto consultado: se a anotação mudar, a resposta antiga some
  const [resposta, setResposta] = useState<{ texto: string; itens: CardSugerido[] } | null>(null);
  const [criando, setCriando] = useState<CardSugerido | null>(null);

  const itens = resposta && resposta.texto === nota.texto ? resposta.itens : null;
  const provedores = () =>
    lerAceiteCards(userId) ? lerAceite(userId).filter((p) => PROVEDORES_DE_CARDS.includes(p)) : [];
  const servidorOk = !!servidor?.ativo && servidor.provedores.some((p) => PROVEDORES_DE_CARDS.includes(p));
  const consentiu = chaveCards && aceitos.some((p) => PROVEDORES_DE_CARDS.includes(p));
  const meus = getAllFlashcards().filter((c) => c.user_id === userId && !c.isDeleted);

  const pedir = async () => {
    if (!navigator.onLine) return setAviso(MENSAGENS.sem_internet);
    if (emPausa(userId)) return setAviso(SEM_COTA);
    if (emPausa(userId, Date.now(), PAUSA)) return setAviso(MENSAGENS.limite_cards);
    setBuscando(true);
    setAviso('');
    try {
      const chave = gerarChaveConceito(subBaralho);
      const frentes = chave
        ? meus.filter((c) => gerarChaveConceito(c.topico ?? '') === chave).map((c) => textoSimples(c.front))
        : [];
      const r = await buscarSugestoes({ userId, texto: nota.texto, conceito, frentes, aceitos: provedores });
      if (r.tipo === 'ok') {
        setResposta({ texto: nota.texto, itens: r.itens });
      } else if (r.tipo === 'curta') {
        setAviso('Escreva pelo menos 3 palavras.');
      } else {
        if (r.codigo === 'limite_diario') pausarAteAmanha(userId);
        if (r.codigo === 'limite_cards') pausarAteAmanha(userId, Date.now(), PAUSA);
        setAviso(MENSAGENS[r.codigo]);
      }
    } finally {
      setBuscando(false);
    }
  };

  const descartar = (item: CardSugerido) => {
    descartarSugestao(userId, nota.texto, item.frente);
    setResposta((r) => r && { ...r, itens: r.itens.filter((i) => i !== item) });
  };

  return (
    <section className="space-y-2 rounded-lg border border-border/80 bg-card p-4 text-xs" aria-label="Sugestões de card">
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="w-full"
        disabled={buscando || textoNaoSalvo || !servidorOk || !consentiu}
        onClick={() => void pedir()}
      >
        {buscando ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Sparkles aria-hidden="true" />}
        {buscando ? 'Pensando...' : 'Sugerir cards com IA'}
      </Button>

      {!servidor ? (
        <p role="status" className="text-muted-foreground">Verificando a IA...</p>
      ) : !servidorOk ? (
        <p className="text-muted-foreground">
          {navigator.onLine ? 'A IA não está disponível agora.' : 'Sem internet.'} Você ainda pode criar o card à mão.
        </p>
      ) : !consentiu ? (
        <p className="text-muted-foreground">
          Para usar, ligue as duas chaves de IA em{' '}
          <Link to="/configuracoes" className="font-semibold text-primary hover:underline">Configurações</Link>.
        </p>
      ) : textoNaoSalvo ? (
        <p className="text-muted-foreground">Salve as alterações antes de pedir sugestões.</p>
      ) : (
        <p className="text-muted-foreground">Envia o começo desta anotação à Cloudflare.</p>
      )}

      {aviso && <p role="status" className="text-muted-foreground">{aviso}</p>}

      {itens && (
        <div className="space-y-2">
          <p className="font-medium text-muted-foreground">Gerado por IA, confira</p>
          {itens.length === 0 && <p className="text-muted-foreground">Nenhuma sugestão para mostrar.</p>}
          <ul className="space-y-2">
            {itens.map((item) => {
              const parecido = cardParecido(item.frente, meus);
              return (
                <li key={item.frente} className="space-y-1.5 rounded-lg border border-dashed border-primary/50 p-2">
                  {parecido ? (
                    <details>
                      <summary className="cursor-pointer font-medium text-foreground">
                        Você já tem um card parecido. Abrir
                      </summary>
                      <p className="mt-1 whitespace-pre-wrap break-words text-foreground">{textoSimples(parecido.front)}</p>
                      <p className="mt-1 whitespace-pre-wrap break-words text-muted-foreground">{textoSimples(parecido.back)}</p>
                    </details>
                  ) : (
                    <>
                      <p className="break-words font-medium text-foreground">{item.frente}</p>
                      <p className="whitespace-pre-wrap break-words text-muted-foreground">{item.verso}</p>
                    </>
                  )}
                  <div className="flex gap-2">
                    {!parecido && (
                      <Button type="button" size="sm" onClick={() => setCriando(item)}>Criar</Button>
                    )}
                    <Button type="button" size="sm" variant="ghost" onClick={() => descartar(item)}>Descartar</Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {criando && (
        <CriarFlashcardAulaModal
          open
          onClose={() => setCriando(null)}
          aulaDisciplina={disciplina}
          frenteInicial={criando.frente}
          versoInicial={criando.verso}
          topicoInicial={subBaralho}
        />
      )}
    </section>
  );
}
