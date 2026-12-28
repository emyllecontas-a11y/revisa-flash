// src/services/r2StorageService.ts

export async function uploadImagemR2(
  blob: Blob,
  nomeOriginal: string,
  userId: string,
  hashDedup: string
): Promise<string | null> {
  try {
    // Converte Blob para base64 para trafegar com segurança pela API do servidor
    const buffer = await blob.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    const arquivoBase64 = btoa(binary);

    // Pega o token atual do Clerk da sessão do cliente se disponível
    // @ts-ignore
    const token = window.Clerk?.session ? await window.Clerk.session.getToken() : null;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    console.log(`📤 Enviando upload via /api/r2 para: ${nomeOriginal}`);

    const res = await fetch('/api/r2', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        arquivoBase64,
        nomeOriginal,
        hashDedup,
        contentType: blob.type || 'image/png',
      }),
    });

    if (!res.ok) {
      const erroTexto = await res.text();
      console.error(`❌ Erro no upload R2 via API (HTTP ${res.status}):`, erroTexto);
      return null;
    }

    const data = await res.json();
    console.log(`✅ Upload R2 concluído com sucesso via API:`, data.url);
    return data.url || null;
  } catch (e: any) {
    console.error('❌ Falha ao subir imagem para R2 via API:', e);
    return null;
  }
}
