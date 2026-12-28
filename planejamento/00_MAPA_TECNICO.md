# 00 — Mapa Técnico do Revisa Flash

Base analisada: commit `20a0accb`. Análise do código apenas, sem acesso ao Supabase, Vercel, Clerk ou Cloudflare de produção.

## 1. Arquitetura resumida

SPA React, **local-first**: a interface grava no IndexedDB (RxDB) e sincroniza com o Supabase.

```
React (Vite) ── Contexts / Hooks / Services
      │
      ├─ RxDB + Dexie (IndexedDB) ⇄ Supabase (Postgres, Storage, RPC)
      ├─ Clerk (login; JWT usado no RLS e nas APIs)
      ├─ /api/* (Vercel Functions) → Gemini / Cloudflare Workers AI
      ├─ Cloudflare R2 (imagens do importador TEC)
      └─ Worker proxy de vídeo
```

- Entrada: `index.html` → `src/client.tsx` → `src/router.tsx`.
- Código em `src/routes`, `components`, `contexts`, `hooks`, `services`, `lib`, `utils`.
- PWA com `public/sw.js`. Deploy na Vercel. Repositório ligado ao Lovable (não reescrever histórico, ver `AGENTS.md`).

## 2. Tecnologias

| Área | Tecnologia |
|---|---|
| Base | React 19, TypeScript, Vite 8 |
| Rotas e dados | React Router 7, TanStack Query |
| UI | Tailwind 4, Radix/shadcn, lucide, sonner |
| Dados | RxDB 14, Dexie, Supabase JS |
| Autenticação | Clerk |
| IA | Gemini (REST), Gemma 4 26B (Cloudflare) |
| Voz | Web Speech API (reconhecimento e síntese) |
| Outros | pdf.js/react-pdf, jsPDF, xlsx, hls.js, Recharts |
| Testes | Vitest |

## 3. Banco de dados

### Local (RxDB, `src/lib/db.ts`)

| Domínio | Coleções principais |
|---|---|
| Conteúdo | `disciplines`, `topics`, `subtopicos`, `areas` |
| Flashcards | `decks`, `flashcards` (schema v16) |
| Notas | `study_notes`, `study_note_aliases` |
| Erros e revisão | `errors`, `revisoes`, `revisoes_subtopico` |
| Questões | `banco_questoes`, `cadernos`, `listas*`, `simulados`, `questoes`, `alternativas` |
| Plano de estudos | `study_tasks`, `study_weekly_blocks`, `study_occurrences`, `study_theme_timelines`, `study_extra_events`, `study_plan_pauses` |
| Arquivos | `files`, `aula_materiais`, `pdf_highlights`, `pdf_notes` |
| Controle | `pending_operations`, `user_settings`, `study_records`, `study_sessions` |

### Tabelas centrais (Supabase)

- `decks`: `id, user_id, name, color, isDeleted, is_shared, owner_id, shared_with[]`
- `flashcards`: `id, deck_id, user_id, front, back, topico, front_image_url, back_image_url`, campos de agendamento (`difficulty, stability, dueDate, reps, lapses, state, lastReview`), `shared_card_id, isDeleted`
- `study_notes`: `id, user_id, dia, ordem, texto, texto_ditado, origem, marcadores, vinculos, erro_id, tarefa_prazo, duvida_resolvida_em, conflito_de, server_updated_at, is_deleted`
- `study_note_aliases`: apelidos de disciplinas e tópicos para reconhecimento nas notas

**Lacuna:** `supabase/migrations` não cria as tabelas centrais antigas (`flashcards`, `decks`, `disciplines`, `topics`, `errors`, `profiles` etc.). O schema e o RLS delas não puderam ser verificados.

## 4. Notas

- **Telas:** Diário (`/cerebro`), página do assunto (`/cerebro/assunto/:tipo/:id`), anotação rápida, assistente e modo aula.
- **Gravação:** `notasRepositorio.ts` é o ponto central. Grava local e agenda o envio em 3 s.
- **Voz:** salva primeiro; vínculo com o assunto e pontuação vêm depois.
- **Marcadores:** `duvida`, `errei`, `importante`, `tarefa`.
- **Vínculos:** disciplina, tópico ou subtópico, reconhecidos por texto, contexto ou escolha manual.
- **Sincronização própria** (`notasSync.ts`, `motorDeSync.ts`): não usa `pending_operations`; em conflito, preserva o texto local como cópia.
- **Integrações:** Caderno de Erros (`enviarAoCaderno.ts`) e "Perguntar à IA". Não foi encontrada ligação **notas → flashcards**.
- **Outras anotações, separadas:** `anotacoes_questao`, `pdf_notes` e comentários de questões.

### Flashcards

- Lógica em `FlashcardContext.tsx`; tela em `routes/flashcards.tsx`.
- Criação manual, pela aula e em lote. Não foi encontrada geração por IA.
- Agendamento em `lib/fsrs/scheduler.ts`: é uma **versão simplificada** (multiplicadores fixos), não o FSRS completo.

## 5. IA e voz

| Endpoint | Modelo | Função | Limite por usuário/min |
|---|---|---|---|
| `/api/entender` | Gemma 4 26B | Converte frase livre em comando de lista fechada | 8 |
| `/api/perguntar` | Gemma 4 26B | Responde com base nas anotações (até 30 / 8.000 caracteres) | 8 |
| `/api/pontuar` | Gemini 3.1 Flash Lite, alternativa 2.5 | Pontua texto ditado | 30 |

**Fluxo do assistente:** fala ou texto → `interpretarComando.ts` (regex) → se não reconhecer, `/api/entender` → `executarIntencao.ts` → navegação, resumo ou anotação. A resposta é falada por `falar.ts`.

- Ditado: `useDitadoVoz.ts` (modo comando ou contínuo). No Chrome depende de internet; Firefox não é suportado.
- Modo aula: ditado contínuo que grava trechos como notas.
- A pontuação é descartada se a IA alterar qualquer palavra.

### Chaves

| Variável | Onde fica |
|---|---|
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Servidor |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | Servidor |
| `CLERK_SECRET_KEY` | Servidor (Vercel e Supabase Function) |
| `VITE_CLERK_PUBLISHABLE_KEY`, `VITE_SUPABASE_*` | Navegador (públicas) |
| `VITE_R2_*`, inclusive **secret key** | **Navegador** |

## 6. Arquivos importantes

| Tema | Arquivos |
|---|---|
| Banco e sync | `src/lib/db.ts`, `src/lib/supabaseClient.ts`, `src/services/queueService.ts`, `supabase/migrations/` |
| Notas | `src/services/notas/`, `src/lib/notas/`, `src/components/cerebro/` |
| Flashcards | `src/contexts/FlashcardContext.tsx`, `src/routes/flashcards.tsx`, `src/lib/fsrs/`, `src/hooks/useFSRS.ts`, `src/components/flashcards/` |
| Assistente | `src/components/assistente/`, `src/services/assistente/`, `src/lib/assistente/` |
| Voz | `src/hooks/useDitadoVoz.ts`, `src/lib/falar.ts`, `src/lib/ditadoVoz.ts`, `src/components/aulas/modo-aula/` |
| IA | `api/entender.ts`, `api/perguntar.ts`, `api/pontuar.ts`, `src/services/perguntarIa.ts`, `src/lib/pontuarTexto.ts` |

## 7. Problemas técnicos

### Críticos (segurança)

1. **Segredo do R2 no frontend** (`r2StorageService.ts`). Se as variáveis estiverem configuradas no build, a chave de escrita fica exposta no navegador.
2. **Webhooks sem verificação de assinatura.** `api/webhook.ts` altera metadados de qualquer usuário informado. `supabase/functions/clerk-webhook` (`verify_jwt = false`) permite renovar o período de teste de um `userId`. Falta confirmar se estão publicados.

### Altos

3. **Sync de flashcards:** revisar um card grava `updatedAt`, mas o sync incremental filtra por `updated_at`. A edição só atualiza `updated_at` quando o tópico é enviado. Revisões e edições podem não chegar a outros aparelhos (confirmar colunas e triggers no Supabase).
4. **Schema incompleto no repositório** (ver seção 3).

### Médios

5. Duas implementações de revisão (`FlashcardContext` e `lib/fsrs/service.ts`). `ts-fsrs` está instalado e não é importado; o log de revisão só vai para o console.
6. Arquivos muito grandes: `flashcards.tsx` (~2.600 linhas), `db.ts` (~2.500), `PdfViewer.tsx` (~2.350), `studyPlanService.ts` (~2.100).
7. Verificação de tipos com **44 erros**, 16 deles em `flashcards.tsx` e `FlashcardContext.tsx`.
8. Autenticação e limite de uso duplicados nas três APIs de IA; o limite é em memória, por instância.
9. Bloqueio do período de teste é feito no cliente e libera quem não tem `trialEndsAt`.

### Baixos

10. Repositório com relatórios, diffs, builds antigos (`assets/`) e exportações soltas.
11. `useVozOffline.ts` sem uso.

---

**Verificação executada** (cópia temporária): 652 testes em 57 arquivos passaram. O `xlsx` oficial (CDN) estava inacessível, então foi usada a versão 0.18.5 do npm; isso pode influenciar a contagem de erros de tipo.
