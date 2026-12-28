import type { VercelRequest, VercelResponse } from "@vercel/node";
import { AwsClient } from "aws4fetch";
import { extrairUsuarioReq } from "./_lib/auth.js";

const MAX_SIZE = 10 * 1024 * 1024; // 10MB limit

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '10mb',
    },
  },
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ erro: "Método não permitido" });
  }

  const usuarioId = await extrairUsuarioReq(req);
  if (!usuarioId) {
    return res.status(401).json({ erro: "Não autorizado" });
  }

  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucketName = process.env.R2_BUCKET_NAME?.trim();
  const publicUrl = process.env.R2_PUBLIC_URL?.trim();

  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName || !publicUrl) {
    return res.status(503).json({ erro: "R2 não configurado no servidor" });
  }

  try {
    const { arquivoBase64, nomeOriginal, hashDedup, contentType } = req.body || {};
    
    if (!arquivoBase64 || !nomeOriginal || !hashDedup) {
      return res.status(400).json({ erro: "Parâmetros incompletos" });
    }

    const buffer = Buffer.from(arquivoBase64, 'base64');
    if (buffer.length > MAX_SIZE) {
      return res.status(413).json({ erro: "Arquivo muito grande (limite de 10MB)" });
    }

    const aws = new AwsClient({
      accessKeyId,
      secretAccessKey,
      service: 's3',
      region: 'auto',
    });

    const r2Endpoint = `https://${accountId}.r2.cloudflarestorage.com`;
    const nomeArquivo = `${usuarioId}/${hashDedup}_${nomeOriginal}`;
    const url = `${r2Endpoint}/${bucketName}/${nomeArquivo}`;
    const tipoFinal = contentType || 'image/png';

    const r2Res = await aws.fetch(url, {
      method: 'PUT',
      body: buffer,
      headers: {
        'Content-Type': tipoFinal,
      },
    });

    if (!r2Res.ok) {
      const errText = await r2Res.text();
      console.error(`Erro R2 Cloudflare:`, errText);
      return res.status(502).json({ erro: "Falha ao gravar no R2" });
    }

    return res.status(200).json({ url: `${publicUrl}/${nomeArquivo}` });
  } catch (err) {
    console.error("Erro interno no upload R2:", err);
    return res.status(500).json({ erro: "Erro interno no servidor" });
  }
}
