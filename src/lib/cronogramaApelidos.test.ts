// Testa as regras da aba Temas: grupos, apelidos e atividades.
import { describe, it, expect } from 'vitest';
import {
  ehGrupo, ehAtividade, resolverApelido, mensagemErroGrupo,
  GRUPOS_NAO_DISCIPLINA, APELIDOS_DISCIPLINA,
} from './cronogramaApelidos';

describe('grupos (nunca são disciplina)', () => {
  it('Odontologia, SUS/EBSERH e SUS e EBSERH são grupos, com qualquer maiúscula, acento ou espaço', () => {
    expect(ehGrupo('Odontologia')).toBe(true);
    expect(ehGrupo('  ODONTOLOGIA ')).toBe(true);
    expect(ehGrupo('SUS/EBSERH')).toBe(true);
    expect(ehGrupo('sus/ebserh')).toBe(true);
    expect(ehGrupo('SUS e EBSERH')).toBe(true);
    expect(ehGrupo('sus  e  ebserh')).toBe(true);
  });

  it('disciplinas de verdade não são grupo (inclusive as parecidas)', () => {
    for (const nome of ['SUS', 'EBSERH', 'Legislação EBSERH', 'Odontologia hospitalar', 'Periodontia', 'Patologia oral', '']) {
      expect(ehGrupo(nome)).toBe(false);
    }
  });

  it('a lista de grupos tem exatamente os três nomes combinados', () => {
    expect([...GRUPOS_NAO_DISCIPLINA]).toEqual(['Odontologia', 'SUS/EBSERH', 'SUS e EBSERH']);
  });

  it('a mensagem de erro cita o nome e manda usar a disciplina específica', () => {
    const msg = mensagemErroGrupo('Odontologia', '2026-09-28');
    expect(msg).toContain('"Odontologia"');
    expect(msg).toContain('grupo');
    expect(msg).toContain('Periodontia');
    expect(msg).toContain('2026-09-28');
  });
});

describe('apelidos', () => {
  it('troca o nome curto pelo nome real, ignorando maiúscula e acento', () => {
    expect(resolverApelido('Patologia')).toBe('Patologia oral');
    expect(resolverApelido('  patologia ')).toBe('Patologia oral');
    expect(resolverApelido('EMERGENCIAS MEDICAS')).toBe('Emergências');
    expect(resolverApelido('EBSERH')).toBe('Legislação da EBSERH');
  });

  it('nome sem apelido volta como veio (só sem espaços nas pontas)', () => {
    expect(resolverApelido('  Periodontia ')).toBe('Periodontia');
    expect(resolverApelido('Matemática')).toBe('Matemática');
  });

  it('nenhum apelido aponta para um grupo', () => {
    for (const real of Object.values(APELIDOS_DISCIPLINA)) {
      expect(ehGrupo(real)).toBe(false);
    }
  });

  it('os apelidos em dúvida ficam desligados até a confirmação', () => {
    expect(resolverApelido('Anatomia/Oclusão')).toBe('Anatomia/Oclusão');
    expect(resolverApelido('Pac. Sist. Comprometidos')).toBe('Pac. Sist. Comprometidos');
  });
});

describe('atividades (revisão, simulado, questões)', () => {
  it('reconhece os textos da sua planilha', () => {
    for (const texto of [
      'Revisão geral da semana',
      'Revisão geral',
      'Simulado final SUS/EBSERH',
      'Simulado SUS/EBSERH + revisão de erros',
      'Questões e revisão',
      'Revisão SUS (1/2): leis, decretos, PNAB, RAS',
      'Revisão SUS (2/2) + EBSERH',
      'alternado',
      'Reforço (Português/Matemática)',
      'Fechamento da manhã',
      'Flashcards',
      'Pausa',
      'Almoço',
    ]) {
      expect(ehAtividade(texto), texto).toBe(true);
    }
  });

  it('assunto de verdade não é atividade', () => {
    for (const texto of ['Periodontia', 'SUS: Lei 8080', 'Frações', 'Regra de três simples', 'Revisional de contratos', '', undefined, null]) {
      expect(ehAtividade(texto), String(texto)).toBe(false);
    }
  });
});
