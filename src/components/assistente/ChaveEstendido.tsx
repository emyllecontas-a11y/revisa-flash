// Chave "Assistente de voz estendido". Desligada por padrão.
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { gravarAceiteVoz, lerAceiteVoz, provedoresAtivos } from '@/services/assistente/entenderComContexto';

export function ChaveEstendido({ userId }: { userId: string }) {
  const [ligado, setLigado] = useState(() => lerAceiteVoz(userId).length > 0);
  const [aviso, setAviso] = useState('');

  const alternar = async () => {
    setAviso('');
    if (ligado) {
      gravarAceiteVoz(userId, []);
      return setLigado(false);
    }
    const ativos = await provedoresAtivos();
    if (!ativos.length) return setAviso('O assistente estendido não está disponível agora.');
    gravarAceiteVoz(userId, ativos);
    setLigado(true);
  };

  return (
    <div className="mt-4 space-y-2 border-t border-border pt-4 text-sm">
      <p className="font-semibold text-foreground">Assistente de voz estendido</p>
      <p className="text-foreground/60">
        Entende dúvida, pesquisar depois, anexar à nota, motivo do erro, criar, abrir e ligar notas. Quando ligado, a frase dita e um resumo curto da tela
        (disciplina e tópico) são enviados à IA da Cloudflare. Nada é salvo sem a sua aprovação.
      </p>
      <Button type="button" size="sm" variant="outline" aria-pressed={ligado} onClick={() => void alternar()}>
        {ligado ? 'Desligar' : 'Aceitar e ligar'}
      </Button>
      {aviso && <p role="alert" className="text-destructive">{aviso}</p>}
    </div>
  );
}
