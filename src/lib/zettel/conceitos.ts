import { singular, type Assunto } from '@/lib/notas/reconhecerAssuntos';

/** Gera chave padronizada para conceitos: sem acento, minúscula e cada palavra no singular. */
export function gerarChaveConceito(nome: string): string {
  return (nome.normalize('NFC').match(/[\p{L}\p{N}]+/gu) ?? []).map(singular).join(' ');
}

/** Acha o assunto do catálogo com o mesmo nome ou apelido. */
export function acharNoCatalogo(nome: string, dicionario: Assunto[]): Assunto | null {
  const chave = gerarChaveConceito(nome);
  if (!chave) return null;
  const ordem: Assunto['tipo'][] = ['subtopico', 'topico', 'disciplina'];
  for (const tipo of ordem) {
    const achado = dicionario.find(
      (a) => a.tipo === tipo && [a.nome, ...a.apelidos].some((n) => gerarChaveConceito(n) === chave),
    );
    if (achado) return achado;
  }
  return null;
}

/** Verifica se o nome ou sinônimo bate com algum conceito existente no catálogo. */
export function ehConceitoDoCatalogo(
  nome: string,
  cataplogo: { nome: string; apelidos: string[] }[]
): boolean {
  const chave = gerarChaveConceito(nome);
  return cataplogo.some(c =>
    gerarChaveConceito(c.nome) === chave ||
    c.apelidos.some(a => gerarChaveConceito(a) === chave)
  );
}
