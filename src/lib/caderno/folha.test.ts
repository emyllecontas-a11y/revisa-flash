import { describe, expect, it } from 'vitest';
import { acrescentar, paraHtml, paraTexto, type No } from './folha';

const t = (texto: string): No => ({ nodeType: 3, nodeName: '#text', textContent: texto, childNodes: [] });
const e = (nome: string, ...filhos: No[]): No => ({ nodeType: 1, nodeName: nome, textContent: null, childNodes: filhos });

describe('folha do caderno', () => {
  it('volta a ser texto sem perder títulos, listas, negrito e linhas digitadas', () => {
    const folha = e('DIV',
      e('H3', t('Voz ativa')),
      e('UL', e('LI', t('sujeito é o '), e('STRONG', t('agente'))), e('UL', e('LI', t('sub')))),
      t('escrevi solto'),
      e('DIV', t('outra linha')),
    );
    expect(paraTexto(folha)).toBe('### Voz ativa\n\n- sujeito é o **agente**\n   - sub\n\nescrevi solto\n\noutra linha');
  });

  it('não transforma texto em código', () => {
    const html = paraHtml('pH < 5 <img src=x onerror=alert(1)> [x](javascript:alert(1))');
    expect(html).not.toMatch(/<img|<a /);
    expect(html).toContain('pH &lt; 5');
  });

  it('acrescenta no bloco certo sem mexer no que já existia', () => {
    const atual = '## Verbos\n\n- meu texto\n\n## ❓ Dúvidas para resolver\n\n- d1';
    expect(acrescentar(atual, '## Verbos\n\n- novo\n\n## Crase\n\n- c')).toBe(
      '## Verbos\n\n- meu texto\n- novo\n\n## Crase\n\n- c\n\n## ❓ Dúvidas para resolver\n\n- d1',
    );
  });
});
