// A folha editável. O texto só é redesenhado quando "versao" muda, para o cursor não pular.
import { useLayoutEffect, useRef } from 'react';
import { Bold, Heading2, List, Pilcrow } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { paraHtml, paraTexto } from '@/lib/caderno/folha';
import './caderno.css';

const FERRAMENTAS = [
  { rotulo: 'Título', icone: Heading2, comando: 'formatBlock', valor: 'h3' },
  { rotulo: 'Texto', icone: Pilcrow, comando: 'formatBlock', valor: 'p' },
  { rotulo: 'Lista', icone: List, comando: 'insertUnorderedList', valor: undefined },
  { rotulo: 'Negrito', icone: Bold, comando: 'bold', valor: undefined },
];

export function FolhaDoCaderno({ titulo, texto, versao, onMudar }: {
  titulo: string;
  texto: string;
  versao: number;
  onMudar: (texto: string) => void;
}) {
  const folha = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (folha.current) folha.current.innerHTML = paraHtml(texto);
  }, [versao]);

  const mudou = () => folha.current && onMudar(paraTexto(folha.current));

  return (
    <div className="space-y-3">
      <div className="sticky top-2 z-10 flex flex-wrap gap-2 rounded-xl border border-border bg-card p-2" role="toolbar" aria-label="Formatação">
        {FERRAMENTAS.map(({ rotulo, icone: Icone, comando, valor }) => (
          <Button
            key={rotulo}
            type="button"
            variant="ghost"
            size="sm"
            // Mantém o cursor na folha
            onMouseDown={(ev) => ev.preventDefault()}
            onClick={() => {
              folha.current?.focus();
              document.execCommand(comando, false, valor);
              mudou();
            }}
          >
            <Icone aria-hidden="true" />
            {rotulo}
          </Button>
        ))}
      </div>
      <div className="caderno">
        <h1 className="caderno-titulo">{titulo}</h1>
        <div
          ref={folha}
          className="caderno-folha"
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label={`Caderno de ${titulo}`}
          spellCheck
          onInput={mudou}
          // Colar entra só como texto, sem a formatação de outro site
          onPaste={(ev) => {
            ev.preventDefault();
            document.execCommand('insertText', false, ev.clipboardData.getData('text/plain'));
          }}
          onDrop={(ev) => ev.preventDefault()}
        />
      </div>
    </div>
  );
}
