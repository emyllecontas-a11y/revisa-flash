// Follow this setup guide to integrate the Deno language server with your editor:
// https://deno.land/manual/getting_started/setup_your_environment
// This enables autocomplete, go to definition, etc.

// Setup type definitions for built-in Supabase Runtime APIs
import "@supabase/functions-js/edge-runtime.d.ts";

console.log("🚀 Clerk Webhook Function iniciada!");

const TOLERANCIA_TEMPO_MS = 5 * 60 * 1000; // 5 minutos

async function verificarAssinaturaSvixDeno(req: Request): Promise<boolean> {
  const secret = Deno.env.get("CLERK_WEBHOOK_SECRET");
  if (!secret) return false;

  const svixId = req.headers.get("svix-id");
  const svixTimestamp = req.headers.get("svix-timestamp");
  const svixSignature = req.headers.get("svix-signature");

  if (!svixId || !svixTimestamp || !svixSignature) {
    return false;
  }

  const timestampNum = parseInt(svixTimestamp, 10);
  if (isNaN(timestampNum) || Math.abs(Date.now() - timestampNum * 1000) > TOLERANCIA_TEMPO_MS) {
    return false;
  }

  const clonedReq = req.clone();
  const rawBody = await clonedReq.text();
  const signedContent = `${svixId}.${svixTimestamp}.${rawBody}`;

  const secretBytes = Uint8Array.from(
    atob(secret.startsWith("whsec_") ? secret.slice(6) : secret),
    (c) => c.charCodeAt(0)
  );

  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    secretBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signatureBuffer = await crypto.subtle.sign(
    "HMAC",
    key,
    enc.encode(signedContent)
  );

  const computedHash = btoa(String.fromCharCode(...new Uint8Array(signatureBuffer)));

  const signatures = svixSignature.split(" ");
  for (const sig of signatures) {
    const [version, hash] = sig.split(",");
    if (version === "v1" && hash === computedHash) {
      return true;
    }
  }

  return false;
}

// ============================================================
// FUNÇÃO PRINCIPAL – recebe o webhook do Clerk
// ============================================================
Deno.serve(async (req) => {
  try {
    // 1. Verifica se é uma requisição POST
    if (req.method !== "POST") {
      return new Response("Method not allowed", { status: 405 });
    }

    // 2. Verifica assinatura Svix
    if (!(await verificarAssinaturaSvixDeno(req))) {
      return new Response("Unauthorized webhook signature", { status: 401 });
    }

    // 3. Lê o corpo da requisição
    const payload = await req.json();
    const eventType = payload.type;

    console.log(`📨 Evento recebido: ${eventType}`);

    // 4. Só processa eventos de criação de usuário
    if (eventType !== "user.created") {
      return new Response(`Evento ${eventType} ignorado`, { status: 200 });
    }

    // 5. Extrai o ID do usuário
    const userId = payload.data.id;
    if (!userId) {
      console.error("❌ User ID não encontrado no payload");
      return new Response("User ID não encontrado", { status: 400 });
    }

    console.log(`👤 Novo usuário criado: ${userId}`);

    // 6. Calcula a data de expiração (30 dias a partir de agora)
    const trialEndsAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    console.log(`📅 Trial expira em: ${trialEndsAt}`);

    // 7. Obtém a Secret Key do Clerk das variáveis de ambiente
    const CLERK_SECRET_KEY = Deno.env.get("CLERK_SECRET_KEY");
    if (!CLERK_SECRET_KEY) {
      console.error("❌ CLERK_SECRET_KEY não configurada");
      return new Response("CLERK_SECRET_KEY não configurada", { status: 500 });
    }

    // 8. Atualiza os metadados públicos do usuário no Clerk
    const clerkRes = await fetch(`https://api.clerk.com/v1/users/${userId}/metadata`, {
      method: "PATCH",
      headers: {
        "Authorization": `Bearer ${CLERK_SECRET_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        public_metadata: {
          trialEndsAt: trialEndsAt,
        },
      }),
    });

    if (!clerkRes.ok) {
      const errorText = await clerkRes.text();
      console.error(`❌ Erro ao atualizar metadados (${clerkRes.status}):`, errorText);
      return new Response(`Erro ao atualizar metadados: ${errorText}`, { status: 500 });
    }

    console.log(`✅ Metadados atualizados para usuário ${userId}: trialEndsAt = ${trialEndsAt}`);
    return new Response(JSON.stringify({ success: true, trialEndsAt }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });

  } catch (error) {
    console.error("❌ Erro no webhook:", error);
    return new Response(`Erro interno: ${error.message}`, { status: 500 });
  }
});
