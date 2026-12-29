// A folha editável. O texto só é redesenhado quando "versao" muda, para o cursor não pular.
import { useLayoutEffect, useRef, useState } from 'react';
import { Bold, Heading2, List, Pilcrow } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { juntarPaginas, paginar, paraHtml, paraTexto } from '@/lib/caderno/folha';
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
    paginas.current = paginar(texto);
    setPagina(0);
    setDesenho((d) => d + 1);
  }, [versao]);

  const paginas = useRef<string[]>(['']);
  const [pagina, setPagina] = useState(0);
  const [desenho, setDesenho] = useState(0);
  useLayoutEffect(() => {
    if (folha.current) folha.current.innerHTML = paraHtml(paginas.current[pagina] ?? '');
  }, [pagina, desenho]);

  const mudou = () => {
    if (!folha.current) return;
    paginas.current[pagina] = paraTexto(folha.current);
    onMudar(juntarPaginas(paginas.current));
  };

  const novaPagina = () => {
    paginas.current.splice(pagina + 1, 0, '');
    onMudar(juntarPaginas(paginas.current));
    setPagina(pagina + 1);
  };

  // Reduz a imagem antes de guardar, para o caderno não ficar pesado
  const inserirImagem = async (arquivo?: File | null) => {
    if (!arquivo?.type.startsWith('image/')) return;
    const img = await createImageBitmap(arquivo);
    const escala = Math.min(1, 900 / img.width);
    const tela = document.createElement('canvas');
    tela.width = img.width * escala;
    tela.height = img.height * escala;
    const ctx = tela.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, tela.width, tela.height);
    ctx.drawImage(img, 0, 0, tela.width, tela.height);
    folha.current?.focus();
    document.execCommand('insertImage', false, tela.toDataURL('image/jpeg', 0.7));
    mudou();
  };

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
        {[['Preto', '#1f1f1f'], ['Vermelho', '#d32f2f'], ['Azul', '#1565c0'], ['Verde', '#2e7d32'], ['Roxo', '#7b1fa2']].map(([nome, cor]) => (
          <button
            key={cor}
            type="button"
            title={`Letra ${nome}`}
            aria-label={`Letra ${nome}`}
            className="h-7 w-7 self-center rounded-full border border-border"
            style={{ background: cor }}
            onMouseDown={(ev) => ev.preventDefault()}
            onClick={() => {
              document.execCommand('foreColor', false, cor);
              mudou();
            }}
          />
        ))}
        <label className="cursor-pointer self-center px-2 text-sm">
          Imagem
          <input type="file" accept="image/*" hidden onChange={(ev) => { void inserirImagem(ev.target.files?.[0]); ev.target.value = ''; }} />
        </label>
      </div>
      <div className="flex items-center justify-center gap-2 text-sm">
        <Button type="button" variant="outline" size="sm" disabled={pagina === 0} onClick={() => setPagina(pagina - 1)}>Anterior</Button>
        <span>Página {pagina + 1} de {paginas.current.length}</span>
        <Button type="button" variant="outline" size="sm" disabled={pagina >= paginas.current.length - 1} onClick={() => setPagina(pagina + 1)}>Próxima</Button>
        <Button type="button" variant="outline" size="sm" onClick={novaPagina}>Nova página</Button>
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
            const imagem = Array.from(ev.clipboardData.files).find((f) => f.type.startsWith('image/'));
            if (imagem) return void inserirImagem(imagem);
            document.execCommand('insertText', false, ev.clipboardData.getData('text/plain'));
          }}
          onDrop={(ev) => ev.preventDefault()}
        />
      </div>
    </div>
  );
}
