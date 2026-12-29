// Conexões da IA na página da ficha. Tracejada = sugestão; cheia = aceita.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LoaderCircle, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { extrairTituloNota } from '@/lib/notas/zettelkasten';
import { conceitosDaFicha, ligacoesVisiveis, type LigacaoVisivel } from '@/lib/zettel/analise';
import { juntarRepetidas } from '@/lib/zettel/repetidas';
import type { StudyNote } from '@/services/notas/tipos';
import { analisarFicha, ehFicha, type ResultadoAnalise } from '@/services/zettel/analisar';
import { escolherRelacionadas } from '@/services/zettel/complementos';
import { emPausa, lerAceite, pausarAteAmanha } from '@/services/zettel/consentimento';
import { desfazerDecisao, gravarDecisao } from '@/services/zettel/repositorio';
import { ChipDeConceito } from './ChipDeConceito';
import { ConsentimentoIa } from './ConsentimentoIa';
import { PainelComplementos } from './PainelComplementos';
import { PainelRepetidas } from './PainelRepetidas';
import { useConexoes } from './useConexoes';
import { useIaDasNotas } from './useIaDasNotas';

const SEM_COTA = 'O limite de hoje acabou. Nada foi cobrado. Tente amanhã.';

function mensagemDe(r: ResultadoAnalise): string {
  if (r.tipo === 'ja_analisada') return 'Este texto já foi analisado.';
  if (r.tipo === 'curta') return 'Escreva pelo menos 3 palavras para analisar.';
  if (r.tipo === 'ok') {
    return r.conceitos || r.relacoes ? 'Análise concluída.' : 'A IA não encontrou conceitos nesta anotação.';
  }
  return {
    desligada: 'A IA está desligada.',
    consentimento: 'Ligue a chave acima para usar a IA.',
    limite_diario: SEM_COTA,
    limite_complementos: SEM_COTA,
    limite_cards: SEM_COTA,
    muitas: 'Muitos pedidos seguidos. Espere um minuto.',
    sem_internet: 'Sem internet. Suas anotações continuam salvas.',
    erro: 'A IA não respondeu direito. Nada foi alterado.',
  }[r.codigo];
}

export function PainelConexoesIa({
  userId,
  nota,
  textoNaoSalvo,
  ligadasNoAparelho = [],
}: {
  userId: string;
  nota: StudyNote;
  textoNaoSalvo: boolean;
  /** Ids ligados sem IA (vizinhança), para o contexto de "O que falta". */
  ligadasNoAparelho?: string[];
}) {
  const dados = useConexoes(userId);
  const { ligada } = useIaDasNotas(userId);
  const [analisando, setAnalisando] = useState(false);
  const [aviso, setAviso] = useState('');

  const conceitos = conceitosDaFicha(nota.id, dados.analises, dados.links, dados.hashes);
  const visiveis = ligacoesVisiveis(nota.id, dados.links, dados.hashes);
  // Repetidas têm painel próprio
  const ligacoes = visiveis.filter((l) => l.tipo !== 'possivel_duplicata');
  const fichas = dados.notas.filter((n) => n.user_id === userId && ehFicha(n));
  const repetidas = juntarRepetidas(nota, fichas, dados.links, dados.hashes);
  const relacionadas = escolherRelacionadas(nota, fichas, [...ligacoes.map((l) => l.outraId), ...ligadasNoAparelho]);

  const analisar = async () => {
    if (emPausa(userId)) return setAviso(SEM_COTA);
    setAnalisando(true);
    setAviso('');
    try {
      const r = await analisarFicha({
        userId,
        nota,
        notas: dados.notas,
        analises: dados.analises,
        dicionario: dados.dicionario,
        aceitos: () => lerAceite(userId),
      });
      if (r.tipo === 'erro' && r.codigo === 'limite_diario') pausarAteAmanha(userId);
      setAviso(mensagemDe(r));
    } catch {
      setAviso('Não foi possível analisar. Nada foi alterado.');
    } finally {
      setAnalisando(false);
    }
  };

  const falhou = () => void toast.error('Não foi possível salvar sua escolha.');
  const comDesfazer = (texto: string, id: string) =>
    toast(texto, { action: { label: 'Desfazer', onClick: () => void desfazerDecisao(userId, id).catch(falhou) } });

  const decidir = (l: LigacaoVisivel, estado: 'aceita' | 'recusada') =>
    gravarDecisao(userId, {
      link: l.link,
      estado,
      hashA: dados.hashes.get(l.link.nota_a) ?? '',
      hashB: dados.hashes.get(l.link.nota_b) ?? '',
    }).then((id) => comDesfazer(estado === 'aceita' ? 'Ligação aceita.' : 'Ligação recusada.', id), falhou);

  const recusarConceito = (conceito: string) =>
    gravarDecisao(userId, { notaId: nota.id, conceito }).then((id) => comDesfazer('Conceito recusado.', id), falhou);

  const tituloDe = (id: string) => extrairTituloNota(dados.notas.find((n) => n.id === id)?.texto ?? '', id);

  return (
    <>
    {(!dados.carregando || dados.erro) && (
      <PainelRepetidas
        userId={userId}
        nota={nota}
        notas={fichas}
        repetidas={repetidas}
        textoNaoSalvo={textoNaoSalvo}
      />
    )}
    <section className="space-y-3 rounded-lg border border-border/80 bg-card p-4 text-xs" aria-label="Conexões com IA">
      <h2 className="flex items-center gap-2 border-b border-border/40 pb-2 font-semibold text-foreground">
        <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
        Conexões com IA
      </h2>

      <ConsentimentoIa userId={userId} />

      {ligada && (
        <>
          <Button
            type="button"
            size="sm"
            disabled={analisando || dados.carregando || textoNaoSalvo}
            onClick={() => void analisar()}
          >
            {analisando && <LoaderCircle className="animate-spin" aria-hidden="true" />}
            {analisando ? 'Analisando...' : 'Analisar esta anotação'}
          </Button>
          {textoNaoSalvo && <p className="text-muted-foreground">Salve as alterações antes de analisar.</p>}
          {!dados.carregando && (
            <PainelComplementos
              userId={userId}
              nota={nota}
              relacionadas={relacionadas}
              textoNaoSalvo={textoNaoSalvo}
            />
          )}
        </>
      )}

      {aviso && <p role="status" className="text-muted-foreground">{aviso}</p>}

      {dados.erro ? (
        <p role="alert" className="text-destructive">Não foi possível ler as conexões salvas.</p>
      ) : dados.carregando ? (
        <p role="status" className="text-muted-foreground">Carregando conexões...</p>
      ) : (
        <>
          {conceitos.length > 0 && (
            <div>
              <p className="mb-1.5 font-medium text-muted-foreground">Conceitos (sugeridos pela IA)</p>
              <div className="flex flex-wrap gap-1.5">
                {conceitos.map((c) => (
                  <ChipDeConceito
                    key={c.chave}
                    conceito={c}
                    dicionario={dados.dicionario}
                    onRecusar={() => void recusarConceito(c.chave)}
                  />
                ))}
              </div>
            </div>
          )}

          {ligacoes.length === 0 ? (
            <p className="text-muted-foreground">Nenhuma ligação da IA para esta anotação.</p>
          ) : (
            <ul className="space-y-2">
              {ligacoes.map((l) => (
                <li
                  key={l.outraId}
                  className={cn(
                    'space-y-1 rounded-lg border p-2',
                    l.aceita ? 'border-border' : 'border-dashed border-primary/50',
                  )}
                >
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    {l.rotulo}
                    {!l.aceita && ' · sugerida pela IA'}
                  </p>
                  <Link to={`/cerebro/nota/${l.outraId}`} className="block font-medium text-foreground hover:underline">
                    {tituloDe(l.outraId)}
                  </Link>
                  {l.justificativa && <p className="text-muted-foreground">{l.justificativa}</p>}
                  {l.textoMudou && <p className="text-warning">O texto mudou depois desta ligação.</p>}
                  {!l.aceita && (
                    <div className="flex gap-2 pt-1">
                      <Button type="button" size="sm" onClick={() => void decidir(l, 'aceita')}>Aceitar</Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => void decidir(l, 'recusada')}>
                        Recusar
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
    </>
  );
}
