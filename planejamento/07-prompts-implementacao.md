# 07 — Prompts de implementação · Revisa Flash (flashcards)

Base conferida: `emyllecontas-a11y/revisa-flash`, commit `0e144e7` (29/12/2026).
Decisões vinculantes: `05-decisoes-aprovadas.md`. Onde este arquivo diverge da `06-especificacao.md`, **vale este arquivo** (motivos na seção 0.2).

---

## 0. Para Emylle (leia antes; não é para colar no Qwen)

### 0.1 Como usar

1. **Aprovação final: dada em 01/01/2027** (decisões do documento 05, correções da seção 0.2 e leituras da seção 0.3).
2. Copie este arquivo para o projeto (PowerShell):
   ```powershell
   Copy-Item "C:\Users\vande\Downloads\07-prompts-implementacao.md" "C:\Users\vande\revisa-flash\planejamento\07-prompts-implementacao.md"
   ```
3. Faça o **Passo 0** (abaixo).
4. Em cada etapa, abra uma conversa nova no Qwen Code e cole **somente o prompt da etapa**. Cada um manda o Qwen ler as Regras Comuns.
5. Só passe à etapa seguinte depois de testar a atual.

| Ordem | Prompt | Entrega | Publicar |
|---|---|---|---|
| 1 | P1 (etapa A) | Exportação; remove importação e restauração | sozinho |
| 2 | P2 (etapa C, parte 1) | Caminho único de gravação; remove código paralelo | sozinho |
| 3 | P3 (etapa C, parte 2) | Regras de sincronização no servidor | SQL **antes** do app |
| 4 | P4 (etapa B) | Prazos verdadeiros nos botões | sozinho |
| 5 | P5 (etapa D) | Histórico de respostas | SQL **antes** do app |
| 6 | P6 (preparação) | Dia de estudo e motor FSRS, ainda desligado | sozinho |
| 7 | P7 (etapa E) | FSRS ligado, "Errei", limites, recálculo | **junto com P8** |
| 8 | P8 (etapa E) | Cópia de segurança e reinício dos cartões | logo após publicar P7 |
| 9 | P9 | Desfazer e Suspender/Reativar | SQL antes, se houver |
| 10 | P10 | Previsão, Estatísticas, Configurações | sozinho |
| 11 | P11 | Personalização automática do FSRS | sozinho |

### 0.2 Correções sobre a especificação 06

| Na especificação | O que o código ou o teste mostrou | Onde foi corrigido |
|---|---|---|
| RLS com `user_id = auth.uid()` | O app usa o ID do Clerk (texto). Além disso, o dono de baralho compartilhado grava cartões de outros membros. Trocar as policies quebraria o acesso. | P3 |
| Passar a data real ao `ts-fsrs` | Ele conta os dias em UTC. No Brasil, uma resposta às 22h conta como "dia seguinte" (teste: estabilidade 7,3 em vez de 2,3). | P6 |
| Guardar "já zerei" e "já reenviei" em `user_settings` | Esse valor sincroniza: o segundo aparelho nunca reenviaria. O zeramento feito pelo app poderia repetir em um aparelho novo. | P3, P8 |
| Resolver conflito só no aparelho | As datas são comparadas como texto, e a fila offline grava sem comparar. A busca usa a hora da edição, então alterações enviadas com atraso podem não chegar a outro aparelho. | P3 |
| (não previsto) | Hoje responder ou editar um cartão atualiza `updatedAt`, e a sincronização olha `updated_at`. Reenviar sem corrigir isso faria o progresso novo perder para o antigo. | P3 |
| Banco local "v16" | O banco é `revisaflash_db_v18`; 16 é só a versão da coleção de cartões. Trocar o nome do banco apagaria a fila offline. | Regras comuns |
| `user_settings` só com `ALTER TABLE` | A leitura e a gravação passam por funções do Supabase que não estão no repositório. Campos novos poderiam ser ignorados sem erro. | Passo 0, P7 |
| Otimizador recebe uma sequência por cartão | Falhou no teste (`NotEnoughData`). Funciona com um item por trecho do histórico. | P11 |
| Cota de revisões conta o acerto após erro | A decisão diz que a repetição do "Errei" não gasta vaga. | P7 |
| Aviso aos usuários sobre o reinício (§6.5) | O documento 05 deixa o aviso **fora do plano**. Não entra. | — |
| `addFlashcard` | A função se chama `addCard`. | P2 |

### 0.3 Leituras aprovadas

- **Versão substituída:** é guardada quando o conteúdo muda ou quando uma versão antiga é recusada. Cada resposta comum não gera cópia (a partir da etapa D há histórico).
- **Conflito é por cartão inteiro.** Se o dono de um baralho compartilhado editar um cartão depois de um membro estudar offline, o progresso offline desse membro é recusado (fica guardado na cópia).
- **Novos por dia:** quem está com o antigo padrão 20 passa para 100. Valores diferentes de 20 são mantidos, dentro da faixa.
- **"Mostrar tempo de resposta":** passa a mostrar a data embaixo de cada botão.

### 0.4 Passo 0 — diagnóstico do banco (você roda, só leitura)

No Supabase: **SQL Editor → New query**. Cole, rode e salve o resultado inteiro em `planejamento/diagnostico-supabase.json`. O repositório é público: antes de qualquer commit, confira se o arquivo não traz e-mail, chave ou dado pessoal (ou não faça commit dele).

```sql
select jsonb_pretty(jsonb_build_object(
 'colunas', (select jsonb_agg(to_jsonb(c)) from (
    select table_name, column_name, data_type, udt_name, is_nullable, column_default
    from information_schema.columns
    where table_schema='public' and table_name in ('flashcards','decks','user_settings')
    order by table_name, ordinal_position) c),
 'rls', (select jsonb_object_agg(relname, relrowsecurity) from pg_class
    where relnamespace='public'::regnamespace and relname in ('flashcards','decks','user_settings')),
 'policies', (select jsonb_agg(to_jsonb(p)) from pg_policies p
    where schemaname='public' and tablename in ('flashcards','decks','user_settings')),
 'constraints', (select jsonb_agg(jsonb_build_object('tabela', conrelid::regclass::text, 'def', pg_get_constraintdef(oid)))
    from pg_constraint where conrelid in (to_regclass('public.flashcards'), to_regclass('public.decks'), to_regclass('public.user_settings'))),
 'triggers', (select jsonb_agg(pg_get_triggerdef(oid)) from pg_trigger
    where not tgisinternal and tgrelid in (to_regclass('public.flashcards'), to_regclass('public.decks'), to_regclass('public.user_settings'))),
 'funcoes', (select jsonb_agg(pg_get_functiondef(p.oid)) from pg_proc p
    where p.pronamespace='public'::regnamespace and p.prokind='f'
      and p.proname in ('buscar_user_settings_usuario','salvar_user_settings_batch')),
 'contagens', jsonb_build_object(
    'flashcards', (select count(*) from public.flashcards),
    'decks', (select count(*) from public.decks),
    'user_settings', (select count(*) from public.user_settings))
)) as diagnostico;
```

### 0.5 Cuidado ao testar

`npm run dev` usa o **mesmo Supabase** do app publicado. Teste com uma conta de teste.

---

## REGRAS COMUNS (o Qwen lê antes de qualquer prompt)

### R1. Autorização e limites
- A dona do projeto aprovou em 01/01/2027 as decisões do documento 05 e as correções e leituras deste arquivo. A frase "aguardando aprovação final" daquele documento está superada. Isso não dispensa o "autorizado" de cada etapa.
- Execute **somente o prompt colado**. Os demais deste arquivo não estão autorizados.
- A dona do projeto autoriza, **apenas para os arquivos que o prompt da etapa citar**, alterar `FlashcardContext`, `src/lib/fsrs/`, `useFSRS`, schemas de flashcards e o motor de sincronização (`src/lib/db.ts`). Isso substitui, nesta tarefa, as proibições correspondentes de `QWEN.md`/`AGENTS.md`. Também substitui "não instalar dependências" só para as dependências nomeadas no prompt, e "eu rodo os testes": rode você.
- O restante de `QWEN.md`/`AGENTS.md` continua valendo: UTF-8 sem BOM, fim de linha LF, não gravar arquivos com PowerShell, não rodar lint, não reescrever histórico, nenhum segredo em arquivo, log ou resposta.
- Não gere o prompt da próxima fase: ele já está neste arquivo.
- Antes de editar, mostre um plano curto em português simples e aguarde "autorizado".
- **Proibido:** `git push`, commit, executar SQL no Supabase, alterar `.env*`, `settings.json`, `.vercel`, chaves ou configurações locais. Se uma mudança de configuração for inevitável, pare e explique.
- Não adicione funcionalidade fora do prompt. Não refatore o que não foi pedido.
- Não mexa nas revisões de tópicos D1–D5 (`revisaoService`, `subtopicService`, `reagendarRevisoes`, `filaDeRevisao`, `/revisar`, Calendário).
- Se o código real divergir do descrito, pare e informe antes de adaptar.

### R2. Contexto técnico fixo
- React 19, Vite 8, TypeScript, RxDB 14 (Dexie), Supabase, Clerk, Vercel, Lovable. `ts-fsrs@5.4.1` instalado. Testes: Vitest 3.
- Plugins RxDB (`migration`, `update`) são registrados em `src/client.tsx`.
- Banco local: `revisaflash_db_v18`. **Nunca mude `DB_NAME` nem `CURRENT_DB_VERSION`.** Para mudar um schema: incremente `version` da coleção e acrescente `migrationStrategies` (testado: `flashcards` 16→17 com a estratégia `17` preserva os documentos). Coleção nova: `version: 0`.
- O ID de usuário é o do Clerk (texto, `user_...`). Em SQL é `auth.jwt() ->> 'sub'`, nunca `auth.uid()`.
- Baralho compartilhado: cada membro tem sua cópia do cartão (`user_id` próprio), ligada por `shared_card_id`. O dono cria, edita e exclui cópias de outros membros.
- Nomes das colunas remotas: use os de `planejamento/diagnostico-supabase.json`. Se o arquivo faltar e o prompt depender dele, pare.
- `src/utils/date.ts`: data local (`localDateStr`, `parseLocalDate`). Nunca comparar dias com `toISOString()`.

### R3. Dados existentes
- Nunca apagar perguntas, respostas, imagens, baralhos, tópicos ou histórico.
- Exclusão é sempre lógica (`isDeleted`).
- Migrações SQL: arquivo novo em `supabase/migrations/`, idempotente, sem `DROP COLUMN`/`DROP TABLE`, sem substituir policies existentes. Entregue também um SQL de conferência (somente `SELECT`).
- Não apagar a fila `pending_operations`.

### R4. Testes
- Antes de editar, rode e anote a linha de base: `npx vitest run`, `npx tsc --noEmit -p tsconfig.json`, `npm run build`.
- A linha de base **já tem erros de tipo** (cerca de 47). Critério: nenhum erro novo; não conserte os antigos fora do escopo.
- Depois de editar, rode os três de novo. Teste real: executa o código de produção, não uma cópia da lógica. Informe a saída; nunca declare teste que não rodou.
- Testes de RxDB podem usar `fake-indexeddb` (dependência de desenvolvimento autorizada). Testes de SQL podem usar `@electric-sql/pglite` (idem).

### R5. Entrega (igual em todas as etapas)
1. Gere, **fora da pasta do projeto**, `revisa-flash-etapa-<X>.zip` com o projeto **completo e atualizado** (arquivos inteiros, nunca trechos).
2. Na raiz do ZIP ficam `package.json`, `src/`, `supabase/` etc. **Sem** pasta `revisa-flash/` envolvendo tudo.
3. Excluir: `.git/`, `node_modules/`, `dist/`, `.qwen/`, `.env*`, `settings.json`, `.vercel/`, `.dev.vars`, `*.local`, ZIPs, `planejamento/diagnostico-supabase.json`.
4. Liste o conteúdo do ZIP e confirme: sem pasta duplicada, todos os arquivos versionados presentes (exceto os excluídos e os removidos na etapa). Informe a contagem.
5. Resposta final em português simples, com: Resumo · Arquivos criados · Arquivos modificados · Arquivos removidos · Testes (comandos e resultados) · Pendências · Como aplicar · Comando PowerShell · Como validar.
6. Como aplicar (preencha `<X>`; no terminal PowerShell do VS Code):
   ```powershell
   cd "C:\Users\vande\revisa-flash"
   git status          # só podem aparecer arquivos de planejamento/; senão, pare
   git pull
   git switch -c etapa-<X>
   Expand-Archive -LiteralPath "C:\Users\vande\Downloads\revisa-flash-etapa-<X>.zip" -DestinationPath "C:\Users\vande\revisa-flash" -Force
   ```
   Se o ZIP for salvo em outra pasta, informe o caminho real no comando.
7. `Expand-Archive` **não apaga arquivos**. Para cada removido, forneça `Remove-Item -LiteralPath "..."`.
8. Validação antes do push: `npm ci` → `npx vitest run` → `npx tsc --noEmit -p tsconfig.json` → `npm run build` → `git status` e `git diff --stat` (só os arquivos listados) → roteiro de teste manual da etapa. Se houver SQL, diga a ordem: SQL ou publicação primeiro. O commit e o push são da dona do projeto.

---

## P1 — Etapa A: exportação e remoção da importação

```text
Leia "REGRAS COMUNS" em planejamento/07-prompts-implementacao.md e execute somente o P1.

1. OBJETIVO
Cada usuário exporta os próprios cartões. Sai a importação por arquivo e o restaurar backup.

2. CONTEXTO
Em src/routes/configuracoes.tsx:
- importarAnki (~l.348) lê texto/CSV; o input aceita .txt,.apkg,.csv (~l.1017, título "Importar flashcards do Anki").
- exportarBackup (~l.441) e importarBackup (~l.475) usam chaves eot_* do localStorage (legado). Os cartões reais estão no RxDB, então o backup atual não os contém.
- Seção "Backup dos dados" (~l.1067) tem data-tour="aj-backup".

3. ARQUIVOS ENVOLVIDOS
configuracoes.tsx; src/lib/db.ts (só leitura); textos do tour que citem importação ou restauração (procure por "aj-backup", "Anki", "restaurar").

4. CRIAR
src/services/flashcardExport.ts e flashcardExport.test.ts.

5. MODIFICAR
configuracoes.tsx e, se existirem, os textos do tour.

6. ALTERAÇÕES
- flashcardExport.ts:
  - montarExportacao(userId, db): cartões com user_id === userId e isDeleted !== true; baralhos desses cartões.
  - Campos por cartão: id, baralho (nome), topico, front, back, front_image_url, back_image_url, createdAt, dueDate, reps, lapses, stability, difficulty, state, lastReview.
  - paraJson(): { versao: 1, exportadoEm, baralhos, cartoes }.
  - paraCsv(): separador ";", BOM UTF-8 NO ARQUIVO BAIXADO (para o Excel), CRLF, aspas duplicadas, campos com ; " ou quebra de linha entre aspas. Célula que comece com = + - @ recebe apóstrofo na frente (evita fórmula no Excel). O JSON guarda o texto sem alteração.
- Na tela, título "Exportar meus cartões", botões "Baixar JSON" e "Baixar CSV". Nome: revisaflash-cartoes-AAAA-MM-DD (localDateStr). Mantenha data-tour="aj-backup". Aviso curto: as imagens vão como endereço, não como arquivo.
- Remova importarAnki, exportarBackup, importarBackup, o input, a prévia de importação e os estados/refs que só eles usavam (importando, importPreview, showPreview, importStats, fileInputRef, backupFileInputRef).

7. REGRAS DE NEGÓCIO
Só os próprios cartões. Sem restauração pelo usuário. Cartões já importados continuam.

8. FÓRMULAS
Nenhuma.

9. DADOS EXISTENTES
Somente leitura. Não apague chaves eot_* nem altere a exclusão de conta.

10. TESTES
Exclui cartões de outro usuário e excluídos; inclui imagens e tópico; CSV com ; aspas, quebra de linha, acentos e célula iniciada por "="; lista vazia; busca no código confirma que importarAnki e importarBackup não existem.

11. CONCLUSÃO
Os dois arquivos abrem com a quantidade de cartões da conta de teste; não há opção de importar ou restaurar; build e testes passam; nenhum erro de tipo novo.

12. ENTREGA
R5 com <X> = A. Teste manual: exportar, abrir o CSV no Excel, conferir acentos e contagem.
```

---

## P2 — Etapa C (1/2): caminho único de gravação

```text
Leia "REGRAS COMUNS" em planejamento/07-prompts-implementacao.md e execute somente o P2.

1. OBJETIVO
Toda gravação de cartão e baralho passa por um só lugar; falha não passa despercebida; sai o código paralelo. Sem mudança de schema ou SQL.

2. CONTEXTO
src/contexts/FlashcardContext.tsx grava no RxDB e chama o Supabase direto, com a fila offline como reserva, em: setCardMeta, migração de tópicos (useEffect), createDeck, getOrCreateErrorDeck, addCard, reviewCard, deleteDeck, deleteCard, renameDeck, editCard, addMemberToDeck, removeMemberFromDeck.
Defeitos:
- O supabase-js devolve { error } sem lançar exceção. editCard, renameDeck, deleteCard, deleteDeck, addMemberToDeck (insert) e removeMemberFromDeck ignoram o error: a falha some e nada é enfileirado.
- addCard, reviewCard, editCard, deleteCard, deleteDeck e addMemberToDeck gravam updatedAt; o sync (db.ts) filtra por updated_at. Parte das alterações nunca é reenviada.
A fila é src/services/queueService.ts (enqueueOperation mescla por tabela+id; MAX_RETRIES 5; setupQueueListener processa ao mudar a coleção). Existe src/services/syncHelpers.ts (enviarOuEnfileirar), que já trata error.
Código sem consumidor (confirme com busca global): src/hooks/useFSRS.ts, src/lib/fsrs/service.ts, createFlashcard/getFlashcards/updateFlashcard/deleteFlashcard em src/lib/supabaseClient.ts.

3. ARQUIVOS ENVOLVIDOS
FlashcardContext.tsx, queueService.ts, syncHelpers.ts, supabaseClient.ts, flashcards.tsx (mensagens de erro).

4. CRIAR
src/services/flashcardRepository.ts e teste.

5. MODIFICAR
FlashcardContext.tsx, flashcards.tsx, supabaseClient.ts, queueService.ts (só se necessário).
REMOVER: useFSRS.ts, lib/fsrs/service.ts e as quatro funções de supabaseClient.ts.

6. ALTERAÇÕES
- flashcardRepository: inserirCartoes, atualizarCartoes, excluirCartoes, inserirBaralho, atualizarBaralho.
  Cada função: (1) carimba updated_at = new Date().toISOString(); (2) grava no RxDB com incrementalPatch/bulkInsert; (3) enfileira a operação; (4) dispara processPendingOperations() sem bloquear a tela; (5) retorna { local: boolean }. Falha local lança erro.
- Nenhum .from('flashcards') ou .from('decks') de ESCRITA fica fora de queueService/db.ts/sharedSync.
- Substitua updatedAt por updated_at em toda gravação. Na interface Card, mantenha updatedAt opcional apenas para leitura de documentos antigos.
- Fila: atualização com muitas linhas não pode varrer a fila uma vez por item de forma quadrática (addMemberToDeck copia centenas de cartões): use enqueueCreatesEmLote para criações.
- Interface: toast (sonner) quando a gravação local falhar. Quando countFailedOperations() > 0, aviso discreto "Há alterações que não foram enviadas" com botão "Tentar de novo" (retryFailedOperations + processPendingOperations).

7. REGRAS DE NEGÓCIO
Permissões, deduplicação por deck+frente+verso, cópias de baralho compartilhado e exclusão lógica continuam iguais. Não altere o algoritmo de revisão.

8. FÓRMULAS
Nenhuma.

9. DADOS EXISTENTES
Operações já presentes em pending_operations continuam válidas e podem conter updatedAt: não as apague (o P3 as corrige).

10. TESTES (RxDB real em memória; Supabase simulado)
Online; offline enfileira e envia depois; { error } mantém a operação na fila; editar cartão compartilhado enfileira todas as cópias; excluir baralho marca os cartões; updated_at sempre avança; membro sem permissão continua recusado.

11. CONCLUSÃO
Busca no código sem FSRSService, useFSRS ou updatedAt em gravações; edição offline chega ao servidor ao reconectar.

12. ENTREGA
R5 com <X> = C1. Inclua os Remove-Item. Teste manual em dois navegadores: criar, editar offline, reconectar, conferir no outro.
```

---

## P3 — Etapa C (2/2): regras de sincronização

```text
Leia "REGRAS COMUNS" em planejamento/07-prompts-implementacao.md e execute somente o P3.
Exija planejamento/diagnostico-supabase.json. Sem ele, pare.

1. OBJETIVO
Dados chegam aos outros aparelhos; entre versões vale a mais recente e a substituída fica guardada; cartão excluído não reaparece; cada aparelho reenvia tudo uma vez; estrutura do banco versionada.

2. CONTEXTO
src/lib/db.ts:
- syncWithSupabase faz PULL e depois PUSH por coleção. flashcards: pull genérico por user_id + updated_at >= lastSync (buscarTudo pagina de 1000 em 1000). decks: user_id ou shared_with.
- pushWithConflictCheck compara updated_at como TEXTO ("...+00:00" do servidor contra "...Z" local) e há intervalo entre ler e gravar.
- lastSync é a hora do aparelho; updated_at é a hora da edição. Edição feita offline e enviada depois pode ficar antes do lastSync de outro aparelho, que nunca a baixa.
- queueService faz update/insert direto, sem comparar versões.
- Reviews e edições antigas gravaram updatedAt, deixando updated_at atrasado no aparelho.

3. ARQUIVOS ENVOLVIDOS
db.ts, queueService.ts, flashcardRepository.ts, diagnóstico.

4. CRIAR
supabase/migrations/<timestamp>_flashcards_sync_rules.sql
supabase/migrations/<timestamp>_flashcards_estrutura_atual.sql (registro idempotente das colunas reais de flashcards/decks, com IF NOT EXISTS)
supabase/conferencia/etapa_c.sql
src/services/flashcardSync.ts e testes (inclusive SQL com PGlite).

5. MODIFICAR
db.ts (só os trechos de flashcards e decks), queueService.ts.

6. ALTERAÇÕES
SQL (nomes de coluna conforme o diagnóstico; ajuste tipos):
- Coluna server_updated_at timestamptz not null default now() em flashcards e decks, com índice (user_id, server_updated_at).
- Tabela flashcard_revisions(id uuid pk default gen_random_uuid(), card_id text, user_id text, snapshot jsonb, motivo text check (motivo in ('substituida','recusada')), source_updated_at timestamptz, created_at timestamptz default now()). RLS ligado; SELECT apenas com user_id = auth.jwt()->>'sub'; sem INSERT/UPDATE/DELETE para o cliente. Gravada só pela função do gatilho (security definer, search_path fixo).
- Backfill: updated_at = maior valor entre updated_at, updatedAt (se a coluna existir), lastReview e createdAt.
- Gatilho BEFORE INSERT OR UPDATE em flashcards:
    server_updated_at := now()
    se UPDATE:
      se new.updated_at < old.updated_at e não é uma exclusão:
           guarda NEW como 'recusada' e retorna NULL
      se old.isDeleted e não new.isDeleted:
           guarda NEW como 'recusada' e retorna NULL
      se new.isDeleted e não old.isDeleted: aceita SEMPRE, mesmo mais antiga (exclusão vence),
           e new.updated_at := greatest(new.updated_at, old.updated_at)
      se front, back, topico, imagens ou isDeleted mudaram: guarda OLD como 'substituida'
  Em decks: as mesmas regras de data e exclusão, sem tabela de revisões.
- NÃO altere policies existentes. Se o diagnóstico mostrar RLS desligado ou policy ampla, relate como pendência; não corrija aqui.
- Se a tabela tiver outro gatilho que mexa em updated_at, pare e informe.

Cliente (flashcardSync.ts, chamado por syncWithSupabase para decks e flashcards):
Ordem obrigatória: fila → reenvio completo (se pendente) → PUSH → PULL. O push primeiro permite ao servidor guardar a versão recusada antes que o pull a sobrescreva no aparelho.
- PUSH: documentos do user_id atual com alteração desde o último envio; upsert por id em lotes de 200 sem comparar no cliente (o gatilho decide). Envie as mesmas chaves em todas as linhas do lote ou use defaultToNull:false. Não envie updatedAt (se a coluna não existir) nem server_updated_at.
- PULL: server_updated_at >= cursor - 5 min, paginado (buscarTudo). Cursor = maior server_updated_at recebido, salvo em localStorage 'rf_cursor_<tabela>_<userId>'; sem cursor = tudo. Continue baixando baralhos compartilhados (shared_with).
- Aplicação local: compare com Date.parse. Remoto excluído é aplicado mesmo se mais antigo. Local excluído nunca é revivido. Senão vence o updated_at maior; empate: servidor.
- Reenvio completo, UMA vez por aparelho e conta, guardado em localStorage 'rf_reenvio_c_<userId>' (NUNCA em user_settings):
    a) para cada cartão local do usuário: updated_at = max(updated_at, updatedAt, lastReview, createdAt). NUNCA use "agora".
    b) na fila: renomeie data.updatedAt para data.updated_at em flashcards/decks (se a coluna updatedAt não existir no servidor) e reative as operações com failed=true dessas tabelas.
    c) envie todos os baralhos e cartões do usuário, inclusive excluídos.
    d) marque a flag somente se tudo foi aceito sem erro.
- queueService: para flashcards/decks, 'update' sem updated_at recebe o timestamp da operação.
- Retire decks e flashcards do laço genérico, sem mudar as outras coleções. A troca de conta deve zerar também os cursores novos.

7. REGRAS DE NEGÓCIO
Versão mais recente vence; a substituída fica guardada (conteúdo alterado ou versão recusada); exclusão nunca volta.

8. FÓRMULAS
vencedor = max(Date.parse(updated_at)), com exclusão acima de tudo.

9. DADOS EXISTENTES
Nada é apagado. A migração só acrescenta e preenche. O app antigo continua funcionando com o SQL aplicado.

10. TESTES
SQL (PGlite): antiga recusada e guardada; nova aceita e antiga guardada ao mudar conteúdo; revisão comum não gera cópia; excluído não revive; exclusão antiga vence; insert preenche server_updated_at; migração roda duas vezes.
Cliente: formatos "+00:00" e "Z"; edição offline enviada com atraso chega ao segundo aparelho; reenvio roda uma vez por aparelho; falha não marca a flag; documento com updatedAt mais novo não perde.

11. CONCLUSÃO
Dois aparelhos convergem nos cenários: editar nos dois; excluir em um e editar no outro (offline); criar offline.

12. ENTREGA
R5 com <X> = C2. Ordem: 1) backup do banco; 2) SQL no Supabase; 3) conferência; 4) publicar o app.
```

---

## P4 — Etapa B: prazos verdadeiros nos botões

```text
Leia "REGRAS COMUNS" em planejamento/07-prompts-implementacao.md e execute somente o P4.

1. OBJETIVO
Cada botão mostra quando o cartão realmente voltará pelo algoritmo ativo.

2. CONTEXTO
src/routes/flashcards.tsx (~l.1051) tem textos fixos "10 min / 2 dias / 4 dias / 12 dias"; (~l.978) nextReviewTime mostra o vencimento ATUAL como "Próxima revisão".
src/lib/fsrs/scheduler.ts (FSRSScheduler.review, função sem gravação): again S=max(0.1,S×0.5); hard S×0.8; good S×1.5; easy S×2; dias = max(1, round(S)); data = meia-noite local de hoje + dias. Entrada montada em reviewCard: stability||1, difficulty||5.

3. ARQUIVOS ENVOLVIDOS
flashcards.tsx, FlashcardContext.tsx, scheduler.ts (só leitura).

4. CRIAR
src/lib/fsrs/preview.ts e preview.test.ts.

5. MODIFICAR
FlashcardContext.tsx, flashcards.tsx.

6. ALTERAÇÕES
- paraCardState(doc): mova para preview.ts a conversão hoje feita dentro de reviewCard e use a MESMA função nos dois lugares.
- preverIntervalos(doc, scheduler): { again|hard|good|easy: { dias, data } } chamando review sobre cópia.
- Botões: "1 dia" / "N dias". Errei mostra 1 dia (hoje não há repetição na sessão).
- Remova a linha "Próxima revisão". Com settings.show_next_review_time ligado, mostre "dd/mm" sob cada botão.

7. REGRAS DE NEGÓCIO
Não altere o algoritmo nem grave nada na prévia.

8. FÓRMULAS
As do item 2.

9. DADOS EXISTENTES
Nenhuma gravação nova.

10. TESTES
Para os 4 botões e cartões novo, maduro e com S<1: prévia === resultado de review (relógio fixo). O documento não muda.

11. CONCLUSÃO
O que o botão mostra é o que é gravado em dueDate.

12. ENTREGA
R5 com <X> = B.
```

---

## P5 — Etapa D: histórico de respostas

```text
Leia "REGRAS COMUNS" em planejamento/07-prompts-implementacao.md e execute somente o P5.

1. OBJETIVO
Cada resposta de flashcard é guardada e sincronizada.

2. CONTEXTO
reviewCard (FlashcardContext) só faz console.log do registro; getCardHistory devolve um texto fixo. P2 criou flashcardRepository; P3 criou flashcardSync (push antes do pull, cursor server_updated_at).

3. ARQUIVOS ENVOLVIDOS
db.ts, FlashcardContext.tsx, flashcardRepository.ts, flashcardSync.ts, queueService.ts, flashcards.tsx (handleRating, iniciarEstudo).

4. CRIAR
supabase/migrations/<timestamp>_flashcard_reviews.sql, supabase/conferencia/etapa_d.sql, testes.

5. MODIFICAR
db.ts, flashcardRepository.ts, flashcardSync.ts, queueService.ts, FlashcardContext.tsx, flashcards.tsx.

6. ALTERAÇÕES
Coleção RxDB e tabela flashcard_reviews, mesmos nomes (snake_case):
 id, user_id, card_id, deck_id (texto); rating (0–4); kind ('review'|'reschedule'|'reset');
 reviewed_at (ISO/timestamptz); study_day (texto AAAA-MM-DD); elapsed_days, last_scheduled_days, scheduled_days, state_before, state_after (inteiro);
 stability, difficulty, retrievability (número ou nulo); duration_ms (inteiro); session_id (texto);
 lapse_counted, undone (bool, false); card_before (jsonb/objeto: campos SRS antes da resposta); updated_at; isDeleted (false).
 Tabela também com server_updated_at. Índices (user_id, server_updated_at), (card_id, reviewed_at). RLS: dono por auth.jwt()->>'sub' (select, insert, update); sem delete.
 Servidor: num UPDATE, o gatilho mantém os valores antigos de tudo, menos undone, updated_at e server_updated_at (sem lançar erro, para o reenvio não travar). undone nunca volta de true para false.
- db.ts: coleção version 0, incluída no banco e no sync; envio por upsert no id (repetir não duplica).
- registrarResposta no repositório: grava histórico na mesma chamada do cartão.
- Valores nesta etapa: rating again=1, hard=2, good=3, easy=4; retrievability = null (o algoritmo atual não calcula); study_day = localDateStr(); elapsed_days = dias entre lastReview e agora (0 se nunca); state_before/after = valores atuais do algoritmo antigo; lapse_counted = (rating 1); session_id novo a cada iniciarEstudo; duration_ms = da exibição da frente até a resposta, máximo 60000.
- getCardHistory(cardId) passa a ser assíncrono, ordenado por reviewed_at.

7. REGRAS DE NEGÓCIO
Uma linha por resposta. Nunca apagar. Sem interface nova.

8. FÓRMULAS
Nenhuma além das descritas.

9. DADOS EXISTENTES
Não inventar histórico para respostas passadas.

10. TESTES
Uma resposta = uma linha; offline e depois sincroniza; dois aparelhos veem tudo sem duplicar; falha no envio não perde; RLS e gatilho em PGlite.

11. CONCLUSÃO
Responder 3 cartões gera 3 linhas no Supabase, visíveis no segundo aparelho.

12. ENTREGA
R5 com <X> = D. SQL antes de publicar.
```

---

## P6 — Preparação da etapa E: dia de estudo e motor FSRS

```text
Leia "REGRAS COMUNS" em planejamento/07-prompts-implementacao.md e execute somente o P6.

1. OBJETIVO
Criar e testar o dia de estudo e o adaptador FSRS, SEM ligá-los à tela (o app se comporta igual).

2. CONTEXTO VERIFICADO (ts-fsrs 5.4.1)
- default_w tem 21 valores; FSRSVersion "v5.4.1 using FSRS-6.0".
- Calcula dias decorridos pelo calendário UTC: em UTC-3, respostas às 20h30 e 22h do mesmo dia contam 0 e 1 dia.
- Com learning_steps [] e relearning_steps [], devolve sempre state=2 e scheduled_days >= 1, inclusive no Errei. Os estados 1 e 3 são responsabilidade do app. Memória (S, D) é igual para entrada 1, 2 ou 3.
- Pode devolver scheduled_days acima de maximum_interval (ex.: 181 com máximo 180), porque força Difícil < Bom < Fácil.
- get_retrievability(card, now, false) devolve número (sem o false, texto).
- calculate_interval_modifier(r) existe. next_state serve para repetir históricos.

3. ARQUIVOS ENVOLVIDOS
utils/date.ts, lib/fsrs/types.ts (só leitura nesta etapa).

4. CRIAR
src/lib/studyDay.ts, src/lib/fsrs/engine.ts, src/lib/fsrs/params.ts e testes.

5. MODIFICAR
Nada.

6. ALTERAÇÕES
studyDay.ts (aritmética de data local, nunca milissegundos fixos):
 studyDay(date, dayStart) = localDateStr(date - dayStart horas)
 startOfStudyDay(dia, dayStart) = parseLocalDate(dia) com hora dayStart
 dueAtStudyDay(dia, n, dayStart) = startOfStudyDay do dia + n dias via setDate, em ISO
 studyDayDiff(a, b, dayStart) = diferença inteira entre os dias de estudo, mínimo 0
 isDue(card, now, dayStart): falso se suspended ou isDeleted; verdadeiro se state 0; senão studyDay(dueDate) <= studyDay(now)
params.ts: padrão retention 0.90 (0.80–0.95), maximum_interval 180 (30–365), new 100 (0–100), reviews 200 (50–500), day_start 4 (0–6); função que limita e valida; fsrs_params {w[21], version, trained_at, source}; w inválido (tamanho ou NaN) usa o padrão.
engine.ts:
 generatorParameters({ w, request_retention, maximum_interval, enable_fuzz:false, enable_short_term:true, learning_steps:[], relearning_steps:[] })
 DATA SINTÉTICA obrigatória: syn(d) = Date.UTC(ano, mês, dia do studyDay(d), 12). O ts-fsrs só recebe syn(now) e syn(lastReview). O due devolvido por ele é descartado.
 Entrada: state 1 ou 3 é convertido para 2. state 0, ou stability <= 0, é cartão novo (createEmptyCard).
 preview(card, now, settings) e answer(card, rating, now, settings) devolvem { stability, difficulty, retrievability (antes da resposta; null se novo), elapsed_days, scheduledDays, dueDate, state }.
   Errei: scheduledDays 0, dueDate = now, state = 3 se o estado anterior era 2 ou 3; senão 1.
   Outros: scheduledDays = clamp(max(1, round(ts)), 1, max); dueDate = dueAtStudyDay(studyDay(now), scheduledDays); state 2.
 intervalFromStability(S, settings) = clamp(max(1, round(S × calculate_interval_modifier(r))), 1, max)
 retrievability(card, now, settings) via get_retrievability com datas sintéticas.

7. REGRAS DE NEGÓCIO
Estados: 0 novo, 1 aprendendo, 2 revisão, 3 reaprendendo. Notas: 1 Errei, 2 Difícil, 3 Bom, 4 Fácil.

8. FÓRMULAS (implementadas pela biblioteca; não reescrever)
 decay=-w20; factor=0.9^(1/decay)-1; R(t,S)=(1+factor·t/S)^decay; I=S/factor·(r^(1/decay)-1).

9. DADOS EXISTENTES
Nenhum.

10. TESTES (valores obtidos do ts-fsrs 5.4.1; retenção 0.9; tolerância 0.001; "dias" = dias desde a resposta anterior)
- Cartão novo: S = .212 / 1.2931 / 2.3065 / 8.2956; D = 6.4133 / 5.1122 / 2.1181 / 1.
- 5 "Bom" no vencimento, max 36500: S = 2.3065, 10.9643, 46.2802, 162.8622, 497.4472; intervalos 2, 11, 46, 163, 497.
- S=10, D=5, state 2 (Errei/Difícil/Bom/Fácil): t=10 → S 1.3920/23.2469/32.0267/51.2539; t=30 → 1.6162/36.1955/53.5576/91.5791; t=60 → 1.8040/46.3374/70.4214/123.1632.
- Roteiro (nota, dias): (3,0),(3,1),(2,2),(3,5),(1,1),(3,0),(3,2),(4,4) → S = 2.3065, 7.3153, 12.6148, 26.0861, 1.8789, 1.8939, 4.5231, 13.5175.
- calculate_interval_modifier(0.8) = 3.31596.
- Máximo 180 nunca ultrapassado nos 5 "Bom".
- Fuso America/Fortaleza (rode com TZ definido): 20h30 e 22h contam 0 dia; 03h59 é o dia anterior com dayStart 4; dayStart 0 e 6.
- TZ com horário de verão (America/New_York) na virada.
Os números do documento 03 diferem levemente em D; use os acima.

11. CONCLUSÃO
Testes passam; nenhum arquivo existente alterado.

12. ENTREGA
R5 com <X> = E1.
```

---

## P7 — Etapa E: FSRS ligado, "Errei", limites e recálculo

```text
Leia "REGRAS COMUNS" em planejamento/07-prompts-implementacao.md e execute somente o P7.
Exija o diagnóstico do Supabase. NÃO publicar sem o P8.

1. OBJETIVO
Ligar o motor do P6, aplicar a regra do "Errei", os novos limites e o recálculo de datas.

2. CONTEXTO
FlashcardContext: dueCards, stats, calculatePriority (bônus +100 por leech), getIsLeech, getDailyStudyCards (limite geral daily_limit, 70% atrasados, mínimo 5% de novos, show_new_first, intercalação), reviewCard, DEFAULT_SETTINGS (new 20), updateUserSettings (usa RPC salvar_user_settings_batch; não trata falha).
flashcards.tsx: handleRating avança por índice sobre uma cópia antiga dos cartões; daily_limit aparece ~l.830, ~l.1515 e ~l.1532; getStatusBadge usa reps/dueDate; leech ~l.977 e ~l.1436; getDeckStats ~l.299.
configuracoes.tsx: estado flashcardSettings, seção "Passos de aprendizado", handleSaveFlashcardSettings.
user_settings lê e grava por RPC (definições no diagnóstico).

3. ARQUIVOS ENVOLVIDOS
Os acima, db.ts, flashcardRepository.ts, engine.ts, studyDay.ts, preview.ts.

4. CRIAR
src/services/flashcardQueue.ts, flashcardReviewService.ts, flashcardRecalc.ts e testes;
supabase/migrations/<timestamp>_flashcards_fsrs_fields.sql; supabase/conferencia/etapa_e.sql.

5. MODIFICAR
db.ts, FlashcardContext.tsx, flashcards.tsx, configuracoes.tsx, types.ts, flashcardExport.ts (se precisar).
REMOVER: scheduler.ts e preview.ts com seu teste (a prévia passa ao engine).

6. ALTERAÇÕES
Schema:
- flashcards 16→17: desired_retention, decay (número|null), suspended (false), suspended_at (texto|null). migrationStrategies[17].
- user_settings 0→1: desired_retention (0.9), maximum_interval (180). migrationStrategies[1].
- SQL: as mesmas colunas; e CREATE OR REPLACE das duas RPCs de user_settings a partir das definições do diagnóstico, acrescentando os campos novos e preservando assinatura, permissões e segurança. Se já gravarem a linha inteira, não altere e diga por quê. Teste ida e volta dos campos.
- Não use campos em user_settings para marcar reinício ou reenvio.
Resposta (flashcardReviewService): ler cartão → engine.answer → salvar cartão e histórico juntos.
 reps += 1 em toda resposta.
 conta_lapso = rating 1 E state anterior 2 E não existe no histórico, para este cartão e este study_day, linha kind 'review' com lapse_counted e não desfeita.
 gravar: stability, difficulty, retrievability, elapsed_days, scheduled_days, dueDate, state, lastReview=agora, desired_retention, decay=-w20, updated_at.
 histórico: retrievability real, card_before, study_day pelo dayStart.
Fila (flashcardQueue):
 pendentes_errei = state 1 ou 3, já respondidos e vencidos → SEMPRE entram, fora dos limites.
 revisoes = state 2 vencidos, ordenados por R crescente, cortados em max_reviews - usadas_hoje.
 novos = state 0, por createdAt, cortados em new_per_day - novos_hoje. Cota própria, fora do limite de revisões.
 sessao = (pendentes_errei + revisoes, ordenados por R crescente) seguidas de novos. Sem intercalação.
 novos_hoje = cartões cuja primeira resposta do dia tem state_before 0.
 usadas_hoje = cartões cuja primeira resposta do dia tem state_before 2.
 (só kind 'review' e não desfeitas; vem do histórico, vale entre aparelhos; sincronize antes de montar quando houver rede.)
Sessão:
 Errei: o cartão ATUALIZADO volta ao fim da fila, quantas vezes for preciso. Difícil/Bom/Fácil tiram da repetição.
 A lista guarda o cartão atualizado (a prévia usa o estado novo). O contador de progresso considera a fila. Marque "repetição".
 Sair antes de acertar: o cartão continua pendente (já gravado).
 Resumo: Difícil, Bom e Fácil = acertos; Errei = erro.
 Botões: engine.preview; Errei mostra "nesta sessão".
Leech: remover bônus, selo e limiar. "Mais difíceis" continua, ordenado sem o bônus.
Selo: Novo (state 0), Aprendendo (1), Reaprendendo (3), "Para revisar"/"Revisado" (2, por isDue). Vencimentos e contadores de tela usam studyDay/isDue. "Novos" na tela continua mostrando todos (não corrigir).
Configurações: apenas Novos/dia, Revisões/dia, Retenção (%), Intervalo máximo, Início do dia, Mostrar tempo de resposta, com as faixas do params.ts. Remover da tela e do código de leitura: daily_limit, learning_steps, relearning_steps, graduating_interval, easy_interval, leech_threshold, show_new_first (mantidos no schema). updateUserSettings passa pelo repositório, com reenvio em caso de falha.
Recálculo (flashcardRecalc), quando retenção ou intervalo máximo mudam:
 planejar(cards, settings, now) é PURA e devolve as mudanças; aplicar(plano) grava.
 Alvo: não excluídos, não suspensos, state 2, stability > 0, com lastReview. NÃO incluir 1 e 3 (precisam continuar pendentes).
 I = intervalFromStability(S); nova = dueAtStudyDay(studyDay(lastReview), I).
 Se studyDay(nova) < hoje: lista, ordenada por R crescente; offset = i mod 7; due = hoje + offset; scheduled_days = offset (pode passar do máximo).
 S e D não mudam. Uma linha de histórico kind 'reschedule', rating 0, por cartão alterado.
 Antes de salvar: diálogo com total alterado, total distribuído em 7 dias e cartões por período; Cancelar não grava nada.
 Mudar day_start não recalcula.

7. REGRAS DE NEGÓCIO
Tabela da seção 5 do documento 05. Sem repetição em minutos. Sem tratamento de leech.

8. FÓRMULAS
Ver P6 e acima.

9. DADOS EXISTENTES
Não zerar nada aqui (P8). Estados antigos 1/3 não podem travar a fila: 'pendentes_errei' exige dueDate <= agora.

10. TESTES
Errei volta ao fim e repete; um lapso por dia mesmo em duas sessões/aparelhos; novo com Errei não conta lapso; Errei antigo não gasta vaga; limites separados; ordem por R; sair e voltar; recálculo com prévia, cancelar, distribuição 7 dias e estados 1/3 intactos; migração RxDB 16→17 sem perda; ajustes antigos ignorados; suspended fora da fila.

11. CONCLUSÃO
Roteiro completo funciona em conta de teste; nenhum ajuste removido aparece; build e testes passam.

12. ENTREGA
R5 com <X> = E2. Avise em destaque: não publicar sem ter o P8 pronto.
```

---

## P8 — Etapa E: cópia de segurança e reinício

```text
Leia "REGRAS COMUNS" em planejamento/07-prompts-implementacao.md e execute somente o P8.
Você escreve e testa os scripts. Quem executa no Supabase é a dona do projeto.

1. OBJETIVO
Zerar o progresso de todos, uma única vez, depois de uma cópia conferida.

2. CONTEXTO
O reinício é feito no servidor (de uma vez, para todos). O gatilho do P3 faz o updated_at novo vencer versões antigas dos aparelhos, e o pull por server_updated_at leva o resultado a cada um.

3. ARQUIVOS ENVOLVIDOS
Diagnóstico e migrações de P3, P5, P7.

4. CRIAR
supabase/operacoes/e1_copia.sql, e2_conferencia.sql, e3_reinicio.sql, e4_recuperacao.sql, LEIA-ME.md; teste com PGlite.

5. MODIFICAR
flashcardQueue/engine ou histórico apenas se faltar respeitar o marcador 'reset'.

6. ALTERAÇÕES
e1: schema backup_pre_fsrs com cópia integral de flashcards, decks, user_settings e flashcard_reviews (create table as). Recusa sobrescrever cópia existente. Sem permissão para anon/authenticated.
e2: contagem por tabela e por usuário, original × cópia, e md5 ordenado por id. O resultado é a conferência por escrito (salvar em arquivo).
e3, numa transação:
  - aborta se não houver cópia ou se as contagens divergirem;
  - tabela app_operacoes(nome primary key, em timestamptz); aborta se 'reinicio_fsrs' já existir;
  - variável opcional para um único user_id (ensaio em conta de teste; nesse modo não grava o marcador);
  - flashcards (inclusive suspensos): stability=0, difficulty=0, state=0, reps=0, lapses=0, dueDate=now(), scheduled_days=0, elapsed_days=0, lastReview=null, retrievability=null, desired_retention=null, decay=null, updated_at=now();
  - preserva front, back, imagens, topico, deck_id, user_id, shared_card_id, createdAt, isDeleted, suspended;
  - insere por cartão uma linha de histórico kind 'reset' (id = gen_random_uuid()::text, rating 0, reviewed_at = updated_at = now(), study_day = data atual em America/Fortaleza, undone=false, isDeleted=false);
  - user_settings: new_cards_per_day 20→100; demais valores limitados às faixas; desired_retention 0.9, maximum_interval 180, day_start limitado a 0–6 (padrão 4); updated_at=now().
e4: restaura os campos SRS a partir da cópia (total ou um user_id), com updated_at=now(). Uso só pela administradora.
LEIA-ME: avisar que e4 devolve o progresso antigo, mas não as respostas dadas depois.

7. REGRAS DE NEGÓCIO
Zeram datas, contagens, estabilidade e dificuldade. Continuam conteúdo, imagens, baralhos e assuntos. Histórico antigo fica guardado e o FSRS ignora tudo antes do último 'reset' do cartão.

8. FÓRMULAS
Nenhuma.

9. DADOS EXISTENTES
Também oriente baixar um backup do Supabase fora do banco: a cópia no mesmo banco não protege contra perda do projeto.

10. TESTES
PGlite: sem cópia aborta; segunda execução aborta; conteúdo idêntico antes e depois; modo de um usuário não afeta outros; e4 restaura.

11. CONCLUSÃO
Scripts passam nos testes e o LEIA-ME traz a ordem abaixo.

12. ENTREGA
R5 com <X> = E3. Ordem no LEIA-ME:
 1) SQL do P7; 2) ensaio do e3 numa conta de teste; 3) em horário sem uso: e1, e2 (guardar o resultado);
 4) publicar P7+P8 e, em seguida, e3; 5) abrir o app, sincronizar e conferir: cartões como "Novo", conteúdo intacto.
Riscos já aceitos (não tratar): sem aviso aos usuários; aparelho com app antigo pode trazer progresso de alguns cartões; contador de novos.
```

---

## P9 — Desfazer e Suspender/Reativar

```text
Leia "REGRAS COMUNS" em planejamento/07-prompts-implementacao.md e execute somente o P9.

1. OBJETIVO
Desfazer somente a última resposta; suspender e reativar cartões.

2. CONTEXTO
flashcard_reviews tem card_before e undone (P5); flashcards tem suspended e suspended_at (P7); flashcardQueue monta a sessão.

3. ARQUIVOS ENVOLVIDOS
flashcards.tsx, FlashcardContext.tsx, flashcardRepository.ts, flashcardReviewService.ts, flashcardQueue.ts.

4. CRIAR
Testes (e migração só se faltar coluna).

5. MODIFICAR
Os do item 3.

6. ALTERAÇÕES
- Desfazer: botão na sessão (e no resumo), um nível. Restaura card_before com updated_at novo, marca a linha undone=true, devolve o cartão à posição atual, remove a repetição criada e ajusta o resumo. Bloqueado se houver resposta ou 'reschedule'/'reset' posterior do mesmo cartão (inclusive vinda de outro aparelho): mostrar o motivo.
- Suspender: na lista de cartões e durante o estudo (remove da sessão e da repetição). Reativar na lista, com selo "Suspenso".
- Suspensos ficam fora de fila, contadores de vencidos e "Mais difíceis".

7. REGRAS DE NEGÓCIO
Reativar preserva o progresso; data passada entra como atrasado, dentro do limite de revisões. Suspender vale só para a própria cópia.

8. FÓRMULAS
Nenhuma.

9. DADOS EXISTENTES
Desfazer não apaga linha de histórico.

10. TESTES
Desfazer cada nota, inclusive Errei (lapso e cotas voltam); bloqueios; só um nível; suspender/reativar com data passada e futura; sincronização.

11. CONCLUSÃO
Funciona em dois aparelhos.

12. ENTREGA
R5 com <X> = F1.
```

---

## P10 — Previsão, Estatísticas e Configurações

```text
Leia "REGRAS COMUNS" em planejamento/07-prompts-implementacao.md e execute somente o P10.

1. OBJETIVO
Previsão de 30 dias, estatísticas reais e todo ajuste visível com efeito.

2. CONTEXTO
stats no Context inventa retrievability 0.9 e usa totalCards = cartões vencidos; getStabilityOverTime agrupa pela data de criação. recharts já instalado.

3. ARQUIVOS ENVOLVIDOS
flashcards.tsx, FlashcardContext.tsx, configuracoes.tsx.

4. CRIAR
src/services/flashcardStats.ts, flashcardForecast.ts, componente em src/components/flashcards/, testes.

5. MODIFICAR
Os do item 3.

6. ALTERAÇÕES
- Previsão: 30 dias a partir de hoje; state 1,2,3, não suspensos nem excluídos; atrasados somam em hoje; barra por studyDay(dueDate). Não prevê repetições futuras.
- Estatísticas: respostas por dia; taxa de acerto = (notas >= 2) / total; cartões novos, estudados (com ao menos uma resposta) e suspensos. Só kind 'review', não desfeitas; dados anteriores ao reinício continuam contando nas estatísticas.
- "Cards totais" = todos os não excluídos. Remova retrievability fixa e o gráfico por mês de criação.
- Configurações: confirme que cada ajuste na tela altera comportamento, inclusive tema.

7. REGRAS DE NEGÓCIO
Nada de número estimado quando não há dado: mostrar "sem dados".

8. FÓRMULAS
As do item 6.

9. DADOS EXISTENTES
Somente leitura.

10. TESTES
Virada do dia com day_start; atrasados; lista vazia; desfeitas e 'reschedule' fora.

11. CONCLUSÃO
Números batem com uma contagem manual na conta de teste.

12. ENTREGA
R5 com <X> = F2.
```

---

## P11 — Personalização automática do FSRS

```text
Leia "REGRAS COMUNS" em planejamento/07-prompts-implementacao.md e execute somente o P11.

1. OBJETIVO
Com cerca de 400 respostas, e a cada 400 novas, ajustar os 21 parâmetros; trocar só se prever melhor.

2. CONTEXTO VERIFICADO (fsrs-browser 6.6.0, dependência autorizada, versão exata)
- API: init(); new Fsrs().computeParameters(ratings Uint32Array, delta_ts Uint32Array, lengths Uint32Array, progress, enable_short_term, card_ids BigInt64Array, num_relearning_steps, training_config) → Float32Array(21).
- Cada grupo de 'lengths' é UM item de treino: é preciso expandir em prefixos. Um grupo por cartão falha com NotEnoughData (erro "unreachable").
- Em Node, sem threads, funcionou (cerca de 1.500 itens em milissegundos). Passe progress = null e NÃO chame initThreadPool.
- O módulo cria memória WebAssembly "shared". NÃO foi testado em navegador sem isolamento de origem. Primeiro faça uma prova mínima no navegador (npm run build + preview) e peça à dona do projeto para testar no computador e no iPhone. Se falhar, PARE: não adicione cabeçalhos COOP/COEP (podem quebrar Clerk, imagens e vídeos).
- O empacotamento em Web Worker pelo Vite com target safari13 compilou.

3. ARQUIVOS ENVOLVIDOS
engine.ts, params.ts, flashcardRecalc.ts, db.ts, RPCs de user_settings, package.json.

4. CRIAR
src/workers/fsrsOptimizer.worker.ts, src/services/flashcardOptimizer.ts, testes, migração de fsrs_optimizer_state (jsonb).

5. MODIFICAR
db.ts (user_settings 1→2, migrationStrategies[2]), RPCs (como no P7), package.json/lock, ponto de fim de sessão.

6. ALTERAÇÕES
- Gatilho ao fim da sessão, com rede e após sincronizar: n = linhas 'review', não desfeitas, posteriores ao último 'reset' de cada cartão. Se n >= next_trigger (inicial 400), treinar. Estado {last_count, next_trigger, last_trained_at}; next_trigger = n + 400 após tentativa concluída.
- Dados: por cartão, ordenar por reviewed_at; delta_t[0]=0, demais = studyDayDiff. Para cada posição k>=1 com delta_t[k]>0, um item = respostas 0..k. card_ids: um BigInt por item, igual para itens do mesmo cartão.
- Worker: novo a cada treino e encerrado ao final (um panic inutiliza a instância). try/catch; falha mantém os parâmetros e não avança o gatilho, mas espera 24 h antes de repetir. Poucos dados: não é erro para o usuário.
- Comparação no cliente: para cada conjunto (atual e novo), repetir cada cartão com next_state; antes de cada resposta com delta_t>0, R = retrievability prevista com AQUELE conjunto; y = (rating>1). LL = média de -[y·ln R + (1-y)·ln(1-R)], R limitado a [1e-6, 1-1e-6]. Trocar somente se LL_novo < LL_atual. Descartar w inválido.
- Ao trocar: salvar fsrs_params {w, version, trained_at, source:'optimized'} e recalcular com flashcardRecalc (mesma distribuição de 7 dias), SEM prévia e SEM aviso.
- Carregue o pacote só dentro do worker.

7. REGRAS DE NEGÓCIO
Automático. A memória S/D já gravada não é recalculada; só as datas.

8. FÓRMULAS
Log-loss acima.

9. DADOS EXISTENTES
Não alterar histórico (além das linhas 'reschedule').

10. TESTES
Gatilho 399/400/800; expansão em prefixos; 'reset' corta o passado; troca só se menor; falha e NaN mantêm; recálculo silencioso; um teste chama o treino real em Node (globalThis.self = globalThis antes de importar; carregar o .wasm por bytes; import de 'fsrs-browser/fsrs_browser.js').

11. CONCLUSÃO
Treino roda no navegador do computador e do iPhone sem travar a tela; se não rodar, a etapa não é concluída.

12. ENTREGA
R5 com <X> = F3.
```
