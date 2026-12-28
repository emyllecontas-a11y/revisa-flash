// api/webhook.ts
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { verificarAssinaturaSvixBytes } from './_lib/svix.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const secret = process.env.CLERK_WEBHOOK_SECRET || '';
  const svixId = req.headers['svix-id'] as string | undefined;
  const svixTimestamp = req.headers['svix-timestamp'] as string | undefined;
  const svixSignature = req.headers['svix-signature'] as string | undefined;
  const rawBody = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);

  if (!verificarAssinaturaSvixBytes(secret, svixId, svixTimestamp, svixSignature, rawBody)) {
    return res.status(401).json({ error: 'Unauthorized webhook signature' });
  }

  try {
    const event = req.body;
    console.log('📨 Evento recebido:', event.type);

    const userId = event.data?.user_id;
    const subscriptionStatus = event.data?.status;

    if (!userId || !subscriptionStatus) {
      return res.status(400).json({ error: 'Dados incompletos' });
    }

    const clerkSecretKey = process.env.CLERK_SECRET_KEY;

    const response = await fetch(`https://api.clerk.com/v1/users/${userId}/metadata`, {
      method: 'PATCH',
      headers: {
        'Authorization': `Bearer ${clerkSecretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        public_metadata: {
          subscription: {
            status: subscriptionStatus,
            updated_at: new Date().toISOString(),
          }
        }
      })
    });

    if (!response.ok) {
      throw new Error('Erro ao atualizar metadados');
    }

    console.log('✅ Metadados atualizados para o usuário', userId);
    return res.status(200).json({ success: true });

  } catch (error) {
    console.error('❌ Erro:', error);
    return res.status(500).json({ error: 'Erro interno' });
  }
}
