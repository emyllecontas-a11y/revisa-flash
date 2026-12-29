// "O que falta nesta anotação?". Só por clique; o resultado fica na tela e não é gravado.
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LoaderCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { criarNota, proximaOrdem } from '@/services/notas/notasRepositorio';
import type { StudyNote } from '@/services/notas/tipos';
import type { ErroConectar } from '@/services/ia/sugestao';
import { buscarComplementos } from '@/services/zettel/complementos';
import { emPausa, lerAceite, pausarAteAmanha } from '@/services/zettel/consentimento';
import { localDateStr } from '@/utils/date';

const PAUSA = '_complementos';
const SEM_COTA = 'O limite de hoje acabou. Nada foi cobrado. Tente amanhã.';

const MENSAGENS: Record<ErroConectar, string> = {
  desligada: 'A IA está desligada.',
  consentimento: 'Ligue a chave acima para usar a IA.',
  limite_diario: SEM_COTA,
  limite_complementos: 'Você já usou as 10 consultas de hoje. Nada foi cobrado.',
  limite_cards: SEM_COTA,
  muitas: 'Muitos pedidos seguidos. Espere um minuto.',
  sem_internet: 'Sem internet. Suas anotações continuam salvas.',
  erro: 'A IA não respondeu direito. Nada foi alterado.',
};

export function PainelComplementos({
  userId,
  nota,
  relacionadas,
  textoNaoSalvo,
}: {
  userId: string;
  nota: StudyNote;
  relacionadas: StudyNote[];
  textoNaoSalvo: boolean;
}) {
  const navigate = useNavigate();
  const [buscando, setBuscando] = useState(false);
  const [aviso, setAviso] = useState('');
  // Guarda o texto consultado: se a ficha mudar, a resposta antiga some
  const [resposta, setResposta] = useState<{ texto: string; itens: string[] } | null>(null);
  const criando = useRef(false);
  const itens = resposta && resposta.texto === nota.texto ? resposta.itens : null;

  const perguntar = async () => {
    if (emPausa(userId)) return setAviso(SEM_COTA);
    if (emPausa(userId, Date.now(), PAUSA)) return setAviso(MENSAGENS.limite_complementos);
    setBuscando(true);
    setAviso('');
    try {
      const r = await buscarComplementos(nota, relacionadas, () => lerAceite(userId));
      if (r.tipo === 'ok') {
        setResposta({ texto: nota.texto, itens: r.itens });
      } else if (r.tipo === 'curta') {
        setAviso('Escreva pelo menos 3 palavras.');
      } else {
        if (r.codigo === 'limite_diario') pausarAteAmanha(userId);
        if (r.codigo === 'limite_complementos') pausarAteAmanha(userId, Date.now(), PAUSA);
        setAviso(MENSAGENS[r.codigo]);
      }
    } finally {
      setBuscando(false);
    }
  };

  const copiar = async (item: string) => {
    try {
      await navigator.clipboard.writeText(item);
      toast.success('Copiado.');
    } catch {
      toast.error('Não foi possível copiar.');
    }
  };

  // Anotação vazia, no dia de hoje, para ela escrever
  const criar = async () => {
    if (criando.current) return;
    criando.current = true;
    try {
      const hoje = localDateStr();
      await criarNota(userId, hoje, await proximaOrdem(userId, hoje));
      navigate(`/cerebro?dia=${hoje}`);
    } catch {
      toast.error('Não foi possível criar a anotação.');
    } finally {
      criando.current = false;
    }
  };

  return (
    <div className="space-y-2 border-t border-border/40 pt-3">
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={buscando || textoNaoSalvo || itens !== null}
        onClick={() => void perguntar()}
      >
        {buscando && <LoaderCircle className="animate-spin" aria-hidden="true" />}
        {buscando ? 'Pensando...' : 'O que falta nesta anotação?'}
      </Button>
      <p className="text-muted-foreground">
        Envia o começo desta anotação
        {relacionadas.length ? ` e de ${relacionadas.length} ligada(s) a ela` : ''}.
      </p>

      {aviso && <p role="status" className="text-muted-foreground">{aviso}</p>}

      {itens && (
        <div className="space-y-2">
          <p className="font-medium text-muted-foreground">Gerado por IA, confira</p>
          {itens.length === 0 ? (
            <p className="text-muted-foreground">A IA não apontou nada que falte.</p>
          ) : (
            <ul className="space-y-2">
              {itens.map((item) => (
                <li key={item} className="space-y-1 rounded-lg border border-dashed border-primary/50 p-2">
                  <p className="text-foreground">{item}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={() => void copiar(item)}>
                      Copiar
                    </Button>
                    <Button type="button" size="sm" variant="outline" disabled={textoNaoSalvo} onClick={() => void criar()}>
                      Criar nova anotação
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
