import { describe, expect, it } from 'vitest';
import { assistenteDisponivel, ehAtalhoDoMicrofone } from './atalhos';

const tecla = (extra: object = {}) => ({
  code: 'KeyM', altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, repeat: false, ...extra,
});

describe('Alt+M', () => {
  it('só vale Alt+M, sem outras teclas e sem repetição', () => {
    expect(ehAtalhoDoMicrofone(tecla())).toBe(true);
    for (const outra of [{ altKey: false }, { ctrlKey: true }, { shiftKey: true }, { metaKey: true }, { repeat: true }, { code: 'KeyN' }]) {
      expect(ehAtalhoDoMicrofone(tecla(outra))).toBe(false);
    }
  });
});

describe('quando o assistente aparece', () => {
  it('some no celular, sem conta e durante a prova', () => {
    expect(assistenteDisponivel(true, 'u1', 0)).toBe(true);
    expect(assistenteDisponivel(false, 'u1', 0)).toBe(false);
    expect(assistenteDisponivel(true, null, 0)).toBe(false);
    expect(assistenteDisponivel(true, 'u1', 1)).toBe(false);
  });
});
