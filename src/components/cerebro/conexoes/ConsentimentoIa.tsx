// Chave "Conectar minhas anotações com IA". Desligada por padrão.
import { toast } from 'sonner';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { gravarAceite, listaAumentou, removerAceite } from '@/services/zettel/consentimento';
import { apagarSugestoes } from '@/services/zettel/repositorio';
import { useIaDasNotas } from './useIaDasNotas';

const NOMES: Record<string, string> = { cloudflare: 'Cloudflare', groq: 'Groq' };

export function ConsentimentoIa({ userId, comApagar = false }: { userId: string; comApagar?: boolean }) {
  const { servidor, aceitos } = useIaDasNotas(userId);
  const provedores = servidor?.provedores ?? [];
  const marcada = aceitos.length > 0;
  const pedirDeNovo = marcada && !!servidor?.ativo && listaAumentou(provedores, aceitos);
  const id = `ia-notas-${comApagar ? 'config' : 'ficha'}`;

  const apagar = () =>
    apagarSugestoes(userId).then(
      () => toast.success('Sugestões da IA apagadas. Suas decisões foram mantidas.'),
      () => toast.error('Não foi possível apagar as sugestões.'),
    );

  return (
    <div className="space-y-2 text-xs">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="font-medium text-foreground">
          Conectar minhas anotações com IA
        </label>
        <Switch
          id={id}
          checked={marcada}
          // Desligar tem de funcionar sempre, mesmo sem internet
          disabled={!marcada && !servidor?.ativo}
          onCheckedChange={(ligar: boolean) => (ligar ? gravarAceite(userId, provedores) : removerAceite(userId))}
        />
      </div>

      {!servidor ? (
        <p className="text-muted-foreground" role="status">Verificando a IA...</p>
      ) : !servidor.ativo ? (
        <p className="text-muted-foreground">
          A IA não está disponível agora. Suas ligações locais continuam funcionando.
        </p>
      ) : (
        <p className="text-muted-foreground">
          O texto é enviado a um serviço externo de IA ({provedores.map((p) => NOMES[p] ?? p).join(', ')}), que pode
          armazená-lo. Não inclua dados de pacientes nem dados pessoais.
        </p>
      )}

      {pedirDeNovo && (
        <Button type="button" size="sm" variant="outline" onClick={() => gravarAceite(userId, provedores)}>
          A lista de serviços aumentou. Aceitar de novo
        </Button>
      )}

      {comApagar && (
        <Button type="button" size="sm" variant="outline" onClick={() => void apagar()}>
          Apagar sugestões da IA
        </Button>
      )}
    </div>
  );
}
