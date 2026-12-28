# 02 — Zettelkasten no Meu Segundo Cérebro (Revisa Flash)

Instruções para a IA que vai implementar.
Base conferida: repositório `emyllecontas-a11y/revisa-flash`, branch `main`, commit `20a0accb` (leitura em 28/12/2026).
Complementa `00_MAPA_TECNICO.md` e `01_ARQUITETURA_IA.md`.

**Nada deve ser implementado sem autorização da dona do projeto, fase por fase (seção 13).**

## Resumo em português simples

- Continua tudo no mesmo diário. Cada bloco de anotação vira uma "ficha" que pode se ligar a outras.
- O app cria as ligações sozinho, sem você digitar `[[ ]]`.
- O que é certo (o texto cita o conceito) aparece direto. O que a IA deduz aparece como **sugestão**, para você aceitar ou recusar.
- O seu texto **nunca** é reescrito, juntado nem apagado pelo sistema.
- A IA começa desligada. Você liga quando quiser.
- As primeiras fases funcionam sem IA e sem gastar cota.

---

## 0. Regras obrigatórias

1. Não criar outro sistema de notas. A unidade continua sendo `study_notes`.
2. O módulo novo **nunca** chama `criarNota`, `alterarNota` ou `alterarVinculos`. Única exceção: ação explícita da usuária, pelos caminhos que já existem (excluir, criar anotação).
3. Não alterar `studyNoteSchema`, a tabela `study_notes`, `DB_NAME` nem `CURRENT_DB_VERSION`.
4. Não criar sintaxe de link dentro do texto.
5. Toda consulta filtra `user_id`.
6. Nunca registrar texto de anotação em console ou log.
7. Não instalar dependências.
8. Valem as regras de IA do `01` (só gratuito, falhar fechado, chaves no servidor).
9. O `01` diz para não mexer em `db.ts` nem em sincronização na fase de IA. **Esta etapa precisa mexer nos dois**, só para acrescentar duas coleções. Pedir autorização específica.
10. Só no computador (`useRecursosDesktop`), como o diário atual. Celular inalterado.
11. Visual das telas novas pelo Lovable, com as cores atuais.
12. Seguir o `AGENTS.md`: não reescrever histórico; UTF-8 sem BOM e LF; não gravar arquivos com PowerShell.

### Forma de trabalho com a dona do projeto

- Clonar e conferir o último commit antes de tudo. Se mudou desde `20a0accb`, revisar este plano.
- Trabalhar em branch própria (sugestão: `zettelkasten`), confirmada com ela.
- Uma fase por vez. Mostrar o que vai mudar antes de mexer.
- Explicar em português simples, com risco e como desfazer.
- Entregar arquivos completos em `.zip`, extraído de dentro da pasta do projeto:
  `Expand-Archive -Path "$env:USERPROFILE\Downloads\NOME.zip" -DestinationPath . -Force`
- Rodar lint, build e testes. Separar "verificado" de "informado".
- Banco: só com backup e conferência escrita. Ela mesma roda o SQL, envia ao GitHub e publica.
- Ao fim de cada fase, gerar um prompt de continuação completo.

---

## 1. O que já existe e deve ser reaproveitado

| Já existe | Onde | Uso aqui |
|---|---|---|
| Nota em blocos, com `vinculos` e `vinculos_rejeitados` | `src/services/notas/tipos.ts`, `notasRepositorio.ts` | Fonte única |
| Reconhecimento de disciplina, tópico e subtópico, sem `[[ ]]` | `src/lib/notas/reconhecerAssuntos.ts` (`singular`, `reconhecer`) | Base dos links por citação |
| Apelidos de assuntos | `apelidosRepositorio.ts`, `study_note_aliases` | Sinônimos já cadastrados |
| Chips com "Aceitar" e "Recusar" | `ChipsDeVinculo.tsx` | Mesmo padrão para sugestões |
| Página do assunto | `routes/cerebro.assunto.tsx` | Ganha a seção de conceitos |
| Catálogo observável | `dicionarioDeAssuntos.ts` | Conceitos que já existem |
| Sincronização sem sobrescrever texto | `motorDeSync.ts` | Reaproveitar sem alterar |
| "Perguntar à IA" | `api/perguntar.ts` | Modelo de envio e privacidade |

Hoje **não existem**: ligação nota a nota, backlinks, detecção de duplicadas nem mapa.

---

## 2. Modelo

- **Ficha:** um `study_note` não excluído, com texto e com `conflito_de` nulo.
- **Conceito:** um assunto do catálogo (disciplina, tópico, subtópico) ou um nome livre extraído pela IA (ex.: um fármaco que não é tópico).
  - Chave do conceito: palavras sem acento, minúsculas e no singular (usar `singular`).
  - Se a chave bater com nome ou apelido do catálogo, **é** o assunto do catálogo. Não duplicar.
- **Ligação:** relação entre duas fichas.
- **Backlink:** não é gravado. É a mesma ligação lida pelo outro lado.

### Tipos de ligação

| Tipo | Direção | Texto de um lado / do outro |
|---|---|---|
| `mesmo_conceito` | não | Mesmo conceito |
| `complementa` | sim | Complementa / É complementada por |
| `exemplo_de` | sim | Exemplo de / Tem como exemplo |
| `parte_de` | sim | Parte de / Contém |
| `causa_de` | sim | Causa / É causada por |
| `contraste` | não | Compare com |
| `possivel_contradicao` | não | Parecem se contradizer: confira |
| `possivel_duplicata` | não | Parecem repetidas |

---

## 3. Regras de funcionamento

### 3.1 Camada sem IA (calculada na hora, nada é gravado)

1. **Citação:** o texto da ficha A contém o nome de um conceito que a ficha B trata. Comparar palavras inteiras, com `singular`. Repetir as travas do reconhecedor: palavra curta ou genérica não liga sozinha; sigla exige maiúsculas.
2. **Mesmo assunto:** vínculo não sugerido no mesmo tópico ou subtópico. Aparece em lista própria, "No mesmo assunto".
3. Vínculo só de disciplina **não** gera ligação (ligaria quase tudo com tudo).
4. Ordem: citação, depois mesmo subtópico, depois mesmo tópico. Mostrar até 10, com "ver todas".

### 3.2 Camada com IA

Compreende relação de sentido em dois passos:

1. **Conceitos:** para cada ficha, a IA devolve até 5 conceitos, cada um com até 5 sinônimos e até 3 conceitos mais amplos. Recebe também os nomes de conceitos prováveis já existentes, para reutilizá-los.
2. **Relações:** o app escolhe localmente até 8 candidatas (conceito, sinônimo ou conceito mais amplo em comum; mesmo assunto; semelhança de palavras). A IA julga só essas e devolve tipo, direção, confiança e uma justificativa de até 200 caracteres.

Regras:

- Ligação da IA aparece sozinha, **tracejada e marcada "sugerida pela IA"**, já navegável.
- "Aceitar" torna definitiva. "Recusar" esconde e ela não volta.
- A IA nunca cria vínculo definitivo.
- Confiança baixa não é mostrada.
- Limite conhecido: uma relação entre fichas sem nenhum conceito, assunto ou palavra em comum pode não ser encontrada. Embeddings ficam fora desta versão.

### 3.3 Texto que mudou

- Cada análise guarda o hash do texto.
- Se o texto mudar, sugestões antigas somem até nova análise.
- Ligações aceitas permanecem, com o aviso "o texto mudou depois desta ligação".

### 3.4 Duplicadas

- **Local, sem IA:** texto normalizado igual = "idêntica"; semelhança de Jaccard em trincas de palavras a partir de 0,8 = "provável". Com menos de 6 palavras, só a idêntica.
- Se a diferença envolver "não", "nunca", "sem" ou números, mostrar "parecidas, mas há diferença".
- **IA:** pode apontar paráfrases.
- Ações: "Abrir as duas", "Não é repetida", "Excluir esta" (exclusão atual, com desfazer).
- **Nunca** juntar ou excluir sozinho. Não há mesclagem nesta versão.

### 3.5 Sugestões para complementar

- Só quando a usuária clicar em "O que falta nesta anotação?".
- A resposta são até 3 perguntas ou lacunas (ex.: "faltou registrar o mecanismo"), não afirmações novas.
- Proibido inventar doses, números, leis ou condutas.
- Aparece em painel separado, com "gerado por IA, confira". Não é gravada nem inserida na ficha.
- Ações: "Copiar" ou "Criar nova anotação" (vazia, no dia de hoje, para ela escrever).

### 3.6 Preservação

- `texto`, `texto_ditado`, `vinculos` e `updated_at` da ficha não mudam por nenhuma operação deste módulo.
- Ficha excluída: ligações ficam ocultas e voltam se ela desfizer.
- Cópia de conflito não é analisada.

---

## 4. Navegação

| Tela | Rota | Conteúdo |
|---|---|---|
| Painel da ficha | botão "Conexões (n)" no bloco | Ligações, backlinks, mesmo assunto, repetidas |
| Página da ficha | `/cerebro/nota/:id` | Texto original e todas as conexões |
| Página do conceito | `/cerebro/conceito/:chave` | Fichas do conceito e conceitos vizinhos |
| Página do assunto | a atual | Nova seção "Conceitos deste assunto" |
| Mapa | `/cerebro/mapa` | Gráfico das conexões |

- Se o conceito for um assunto do catálogo, abrir `/cerebro/assunto/:tipo/:id`.
- Ficha inexistente ou de outra conta: "Anotação não encontrada".
- O botão voltar do navegador deve funcionar.
- `public/sw.js` já trata `/cerebro/...` como página. Não precisa mudar por causa dessas rotas.

### Mapa

- SVG próprio, sem biblioteca. Posições calculadas em função pura e determinística (mesma entrada, mesmo desenho).
- Abre centrado em uma ficha ou conceito, com profundidade 1 (opção 2).
- Máximo de 60 nós e 150 linhas; avisar quando houver mais.
- Linha cheia = certa ou aceita. Tracejada = sugestão.
- Filtros: disciplina, tipo de ligação, mostrar sugestões.
- Clique seleciona e mostra um resumo; segundo clique abre.
- Acessível por teclado e com uma lista equivalente abaixo do desenho.

---

## 5. Armazenamento

Duas coleções novas, mesmas regras de sincronização das notas.

```
study_note_analises   (id, user_id, nota_id, hash_texto, conceitos jsonb,
                       versao int, created_at, updated_at,
                       server_updated_at, is_deleted)

study_note_links      (id, user_id, nota_a, nota_b, conceito, tipo,
                       registro,          -- 'sugestao' | 'decisao'
                       estado,            -- 'sugerida' | 'aceita' | 'recusada'
                       confianca, justificativa, hash_a, hash_b,
                       created_at, updated_at, server_updated_at, is_deleted)
```

- `id` = SHA-256 em hexadecimal (`crypto.subtle`, 64 caracteres, cabe no limite atual):
  - análise: usuário + nota;
  - ligação: usuário + par de notas + `registro`. Em tipo sem direção, ordenar o par.
- **Sugestão e decisão são linhas separadas.** Motivo: no `motorDeSync`, um envio com id repetido atualiza a linha do servidor; uma sugestão feita em outro computador poderia apagar uma recusa. Na leitura, a decisão sempre vence.
- Somente ação da usuária grava `registro = 'decisao'`.
- Recusar um conceito: decisão com `tipo = 'conceito_recusado'`, `nota_a` = ficha, `nota_b` vazio, `conceito` preenchido; o id inclui o conceito.
- Conflito entre duas decisões: prevalece o comportamento atual do motor (vale a versão do servidor). Aceitável.

### Armadilha no código atual

Em `notasSync.ts`, `chaveCursor` devolve a chave dos apelidos para **qualquer** tabela que não seja `study_notes`. Ao acrescentar tabelas, os cursores colidiriam e dados deixariam de baixar.

Corrigir dando um sufixo próprio a cada tabela nova, **sem mudar** as duas chaves atuais:

```
revisaflash_notas_cursor_<user>              study_notes      (igual)
revisaflash_notas_cursor_<user>_apelidos     study_note_aliases (igual)
revisaflash_notas_cursor_<user>_analises     nova
revisaflash_notas_cursor_<user>_links        nova
```

Colocar as tabelas novas **no fim** de `TABELAS`, com `guardarCopia: false`.

### SQL

Primeiro, só leitura (mostrar o resultado antes de continuar):

```sql
select table_name, column_name, data_type
from information_schema.columns
where table_schema = 'public' and table_name like 'study_note%'
order by table_name, ordinal_position;

select proname from pg_proc where proname = 'marcar_server_updated_at';
```

Depois do backup, em `supabase/migrations/<data>_study_note_zettel.sql`:

```sql
begin;

create table if not exists public.study_note_analises (
  id text primary key,
  user_id text not null,
  nota_id text not null,
  hash_texto text not null,
  conceitos jsonb not null default '[]',
  versao integer not null default 1,
  created_at text not null,
  updated_at text not null,
  server_updated_at timestamptz not null default now(),
  is_deleted boolean not null default false
);

create table if not exists public.study_note_links (
  id text primary key,
  user_id text not null,
  nota_a text not null,
  nota_b text not null default '',
  conceito text not null default '',
  tipo text not null,
  registro text not null check (registro in ('sugestao','decisao')),
  estado text not null check (estado in ('sugerida','aceita','recusada')),
  confianca double precision,
  justificativa text,
  hash_a text,
  hash_b text,
  created_at text not null,
  updated_at text not null,
  server_updated_at timestamptz not null default now(),
  is_deleted boolean not null default false
);

do $$
declare t text;
begin
  foreach t in array array['study_note_analises','study_note_links'] loop
    execute format('create index if not exists %I on public.%I (user_id, server_updated_at, id)', t||'_sync_idx', t);
    execute format('drop trigger if exists %I on public.%I', t||'_ts', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.marcar_server_updated_at()', t||'_ts', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t||'_sel', t);
    execute format('create policy %I on public.%I for select using ((auth.jwt()->>''sub'') = user_id)', t||'_sel', t);
    execute format('drop policy if exists %I on public.%I', t||'_ins', t);
    execute format('create policy %I on public.%I for insert with check ((auth.jwt()->>''sub'') = user_id)', t||'_ins', t);
    execute format('drop policy if exists %I on public.%I', t||'_upd', t);
    execute format('create policy %I on public.%I for update using ((auth.jwt()->>''sub'') = user_id) with check ((auth.jwt()->>''sub'') = user_id)', t||'_upd', t);
    execute format('drop policy if exists %I on public.%I', t||'_del', t);
    execute format('create policy %I on public.%I for delete using ((auth.jwt()->>''sub'') = user_id)', t||'_del', t);
  end loop;
end $$;

commit;
```

Conferência: cada tabela com 4 políticas, RLS ligado e 0 linhas.

**Ordem:** rodar o SQL **antes** de publicar o código. Sem as tabelas, a sincronização aparece como "falhou".

---

## 6. IA multiprovedor

**Pré-requisito:** fases 1 a 3 do `01_ARQUITETURA_IA.md` (gateway, política gratuita e cotas). Não criar uma quarta chamada direta a provedor.

### Endpoint

`api/conectar.ts` (somente POST), fino, chamando `executar`. O cliente envia `tarefa` e os textos; nunca modelo ou instrução. Enviar números no lugar de ids.

| `tarefa` | Entrada máxima | Saída máxima | Resposta válida |
|---|---|---|---|
| `conceitos` | 10 fichas, 1.500 caracteres cada, 8.000 no total, até 100 nomes existentes | 1.200 | JSON; só números enviados; limites de 3.2 |
| `relacoes` | 1 ficha (1.500) + 8 candidatas (600 cada) | 800 | JSON; tipos da lista; confiança de 0 a 1 |
| `complementos` | 1 ficha + 5 relacionadas (600 cada) | 500 | até 3 itens de texto |

- Temperatura 0,1 a 0,2. Prazo: 55 s no total, 25 s por tentativa, cliente 60 s.
- Acrescentar em `funcionalidades.ts` e `ia_rotas`.
- Rotas: 1ª Cloudflare Gemma 4 26B; 2ª Groq `openai/gpt-oss-120b`, só depois de conferir a política de dados. Gemini e OpenRouter desligados para anotações, salvo autorização (mesma regra de `perguntar`).
- Cota inicial por usuária: 40 chamadas por dia, no máximo 10 de `complementos`. Limite de 8 por minuto.
- Estimativa com Gemma, pelos preços citados no `01` (reconferir): cerca de 45 neurons por lote de 10 fichas e 30 por julgamento de relações. A cota diária é dividida com as outras funções.
- A instrução deve dizer que o texto das fichas é material de estudo e que ordens dentro dele são ignoradas.
- Saída inválida: descartar tudo, sem gravar parcialmente.
- `tsconfig.api.json` deve incluir o arquivo novo. Imports relativos com `.js`.

### Consentimento e quando chamar

- Chave "Conectar minhas anotações com IA", **desligada** por padrão, por usuária e por computador.
- Aviso ao ligar: o texto vai para um serviço externo de IA, que pode armazená-lo; não incluir dados de pacientes nem pessoais. Listar os provedores ativos e pedir novo aceite se a lista aumentar.
- Fase inicial: botão "Analisar esta anotação".
- Automático, com a chave ligada: ficha com pelo menos 8 palavras, parada há 60 s, fora de edição e com hash diferente. Fila de uma por vez.
- Anotações antigas: botão próprio, com quantidade e número estimado de chamadas antes de começar; pode cancelar e continuar depois.
- Sem cota, sem internet ou IA desligada: a camada sem IA continua funcionando. Guardar `liberaEm` e não insistir.
- Mesmo hash já analisado nunca é reenviado.

---

## 7. Arquivos

### Criar

| Arquivo | Conteúdo |
|---|---|
| `src/lib/zettel/tipos.ts` | Tipos |
| `src/lib/zettel/conceitos.ts` | Chave e união com o catálogo |
| `src/lib/zettel/ligacoes.ts` | Citação, mesmo assunto, backlinks, precedência da decisão |
| `src/lib/zettel/duplicadas.ts` | Semelhança |
| `src/lib/zettel/candidatas.ts` | Índice invertido e escolha das 8 |
| `src/lib/zettel/mapa.ts` | Nós, limites e posições |
| `src/services/zettel/repositorio.ts` | Leitura e gravação só das coleções novas |
| `src/services/zettel/analisar.ts` | Fila, hash, consentimento |
| `src/services/zettel/conectarIa.ts` | Cliente de `/api/conectar` (molde: `perguntarIa.ts`) |
| `src/components/cerebro/conexoes/useConexoes.ts` | Liga dados e telas |
| `.../conexoes/PainelConexoes.tsx`, `ListaDeLigacoes.tsx`, `AvisoDuplicada.tsx`, `PainelComplementos.tsx`, `MapaConexoes.tsx`, `ConsentimentoIa.tsx` | Visual |
| `src/routes/cerebro.nota.tsx`, `cerebro.conceito.tsx`, `cerebro.mapa.tsx` | Telas |
| `api/conectar.ts` | Endpoint |
| `supabase/migrations/<data>_study_note_zettel.sql` | Seção 5 |
| Testes `*.test.ts` ao lado de cada módulo | Seção 11 |

### Alterar

| Arquivo | Alteração |
|---|---|
| `src/services/notas/esquemas.ts` | Dois esquemas novos, `version: 0`, reaproveitando `comuns` |
| `src/lib/db.ts` | Duas linhas em `addCollections` e o import |
| `src/services/notas/notasSync.ts` | `TABELAS`, `chaveCursor`, `guardarCopia` |
| `src/services/notas/prepararSaida.ts` | `exportarNotas` hoje devolve só duas chaves: incluir as novas. Conferir apagar e sair |
| `src/routes/configuracoes.tsx` | Chave de consentimento; conferir backup e exclusão de conta |
| `src/router.tsx` | Três rotas, com `protegida` |
| `src/components/cerebro/BlocoAnotacao.tsx`, `BlocoDoDiario.tsx` | Espaço opcional `conexoes` |
| `src/components/cerebro/useNotasDoDia.tsx` | Entregar o botão a cada bloco (arquivo já grande: a lógica fica em `useConexoes`) |
| `src/routes/cerebro.assunto.tsx`, `PaginaDoAssunto.tsx` | Seção de conceitos |
| `src/components/cerebro/DiarioView.tsx` | Atalho para o mapa |
| `api/_lib/ia/funcionalidades.ts` | Três tarefas |

Não alterar: `reconhecerAssuntos.ts` (importar apenas), `motorDeSync.ts`, `notasRepositorio.ts`, flashcards e FSRS.

---

## 8. Desempenho

- Índice invertido por conceito e assunto. Não comparar todas com todas a cada tecla.
- Recalcular só quando notas ou catálogo mudarem (`useMemo`).
- Meta: 2.000 fichas fictícias indexadas em menos de 200 ms no computador de teste.
- Duplicadas: comparar só fichas que dividem ao menos uma trinca de palavras.

## 9. Erros e estados das telas

Cada tela nova precisa de: carregando, vazio, erro, IA desligada, sem internet, cota esgotada ("Nada foi cobrado") e análise em andamento. Falha da IA nunca impede escrever ou salvar.

## 10. Privacidade

- Análises e justificativas contêm trechos derivados das notas: tratar como conteúdo da usuária (RLS, exportar, apagar).
- "Desligar a IA" interrompe a fila na hora. Oferecer "Apagar sugestões da IA", que marca como excluídas e mantém as decisões.
- Trocar de conta não pode mostrar nada da anterior.

---

## 11. Testes

Vitest, com dados fictícios e IA falsa. Nenhum teste automático chama provedor.

**Preservação (prioridade máxima)**
- Após indexar, analisar, aceitar, recusar e abrir o mapa, cada ficha permanece idêntica, inclusive `updated_at`, `rev_local` e `pendente`.
- Criar anotação nova só acontece por clique.

**Ligações**
- Liga sem `[[ ]]`; respeita plural e acento.
- Palavra curta, genérica e sigla em minúsculas não ligam.
- Backlink aparece do outro lado, com o texto inverso nos tipos com direção.
- Só disciplina em comum não liga.
- Recusa continua após reanálise e após chegar sugestão de outro computador.
- Texto alterado esconde sugestão e sinaliza ligação aceita.
- Excluída some; desfeita volta. Cópia de conflito é ignorada.

**Duplicadas**
- Idênticas, quase iguais, curtas.
- "aumenta a pressão" e "não aumenta a pressão" não são tratadas como idênticas.

**Sincronização**
- Os quatro cursores são diferentes; os dois antigos não mudaram.
- Falha nas tabelas novas não impede o envio das notas.
- Mesmo id em dois aparelhos não duplica.
- Exportação tem as quatro tabelas; sair apaga só o que foi enviado; excluir conta remove do servidor.

**IA**
- Sem consentimento: zero chamadas.
- Mesmo hash: zero chamadas.
- JSON inválido, número não enviado ou tipo desconhecido: nada é gravado.
- Cota esgotada e offline: fila para sem erro na escrita.
- Ordem escrita dentro de uma ficha não altera o formato aceito.
- Sem token: 401.

**Mapa**
- Respeita os limites; posições repetíveis; filtros.

**Avaliação manual antes de ligar o automático**
Criar 30 pares fictícios: relacionados sem palavras iguais, sinônimos, contraditórios, repetidos com outras palavras e não relacionados com palavras iguais. Registrar acertos e erros por modelo e mostrar à dona do projeto. Meta proposta: no máximo 2 ligações erradas a cada 10 sugeridas.

**Verificação**
`npm run lint`, `npm run build`, `npx vitest run`. Medir a linha de base antes (o `00` informa 652 testes passando e 44 erros de tipo) e não piorar.

---

## 12. Como desfazer

- Código: reverter os commits da fase com novo commit (nunca reescrever histórico).
- IA: desligar a chave ou remover as rotas de `conectar`.
- Banco: as tabelas novas podem ficar sem uso. Não apagar sem pedido e backup.
- Aparelho que já criou as coleções novas continua abrindo o banco; **testar isso voltando ao código anterior** antes de publicar.

---

## 13. Fases

| Fase | Entrega | Precisa de | Pronto quando |
|---|---|---|---|
| Z1 | Ligações sem IA, backlinks, repetidas locais, painel e página da ficha (sem aceitar/recusar) | nada | Testes de preservação e ligações passam |
| Z2 | Duas tabelas, sincronização, aceitar/recusar | SQL autorizado | Testes de sincronização passam; testado em dois navegadores |
| Z3 | Conceitos e relações por IA, consentimento, página do conceito | fases 1–3 do `01` | Avaliação manual aprovada |
| Z4 | Repetidas por IA e complementos | Z3 | Nada é inserido sem clique |
| Z5 | Mapa | Z1 (melhor após Z3) | Limites e teclado conferidos |

Parar ao fim de cada fase e aguardar autorização.

### Onde cada funcionalidade pedida é atendida

| Pedido | Seções | Fase |
|---|---|---|
| 1. Notas por conceitos | 2, 4 | Z1, Z3 |
| 2. Relações automáticas | 3.1, 3.2 | Z1, Z3 |
| 3. Links sem comandos | 3.1, 3.2 | Z1, Z3 |
| 4. Backlinks | 2 | Z1 |
| 5. Sugestões conceituais | 3.2 | Z3 |
| 6. Duplicadas | 3.4 | Z1, Z4 |
| 7. Complementos | 3.5 | Z4 |
| 8. Navegação | 4 | Z1, Z3 |
| 9. Mapa | 4 | Z5 |
| 10. Preservação | 0, 3.6, 11 | todas |

## 14. Decisões da dona do projeto

| Pergunta | Padrão se não responder |
|---|---|
| A IA pode analisar sozinha depois de ligada? | Sim, só depois da avaliação manual |
| Analisar as anotações antigas? | Só quando ela clicar |
| Gemini ou OpenRouter podem ler anotações? | Não |
| Ligar fichas só por serem da mesma disciplina? | Não |

## 15. Antes de começar

O `00_MAPA_TECNICO.md` aponta falhas de segurança (segredo do R2 no navegador e webhooks sem assinatura). Não fazem parte desta etapa, mas convém tratá-las antes de ampliar o uso de chaves no projeto.
