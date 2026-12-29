// Teste de "fumaça": os atalhos são anunciados. Clicar e apertar teclas só dá para conferir no app.
import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { BotaoAssistente } from './BotaoAssistente';
import { PainelAssistente } from './PainelAssistente';

const nada = () => {};

describe('atalhos do assistente', () => {
  it('o botão anuncia os dois atalhos', () => {
    const html = renderToString(<BotaoAssistente aberto={false} onClick={nada} />);
    expect(html).toContain('aria-keyshortcuts="Control+Shift+Space Alt+M"');
  });

  it('o microfone anuncia Alt+M', () => {
    const html = renderToString(
      <PainelAssistente
        opcoes={[]} onOpcao={nada} mudo={false} onAlternarSom={nada} estado="parado" transcricao="" resposta=""
        proximas={[]} offline={false} mensagemErro="" mostrarAviso={false} valorTexto="" onMudarTexto={nada}
        onEnviar={nada} onMicrofone={nada} onExemplo={nada} onFecharAviso={nada} onFechar={nada}
      />,
    );
    expect(html).toContain('aria-keyshortcuts="Alt+M"');
  });
});
