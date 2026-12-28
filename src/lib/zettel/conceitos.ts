import { singular } from '@/lib/notas/reconhecerAssuntos';

/** Gera chave padronizada para conceitos, minúscula e singular. */
export function gerarChaveConceito(nome: string): string {
  return singular(nome.toLowerCase().trim());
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
