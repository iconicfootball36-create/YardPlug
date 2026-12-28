import crypto from 'node:crypto';

export const config = {
  api: {
    bodyParser: false,
  },
};

interface ApiReq {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  [Symbol.asyncIterator]?: () => AsyncIterator<Buffer | Uint8Array | string>;
}

interface ApiRes {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => { json: (body: unknown) => void };
}

function getHeader(req: ApiReq, name: string): string {
  const raw = req.headers[name.toLowerCase()];
  if (Array.isArray(raw)) return (raw[0] || '').trim();
  return (raw || '').trim();
}

function getWebhookHash(): string {
  const raw = (process.env.FLUTTERWAVE_WEBHOOK_HASH || '')
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2')
    .trim();
  if (!raw || raw.startsWith('MY_')) return '';
  return raw;
}

function timingSafeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function readRawBody(req: ApiReq): Promise<Buffer> {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return Buffer.from(req.body, 'utf8');
  if (typeof req[Symbol.asyncIterator] === 'function') {
    const chunks: Buffer[] = [];
    for await (const chunk of req as AsyncIterable<Buffer | Uint8Array | string>) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }
  return Buffer.alloc(0);
}

export default async function handler(req: ApiReq, res: ApiRes): Promise<void> {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  const expectedHash = getWebhookHash();
  if (!expectedHash) {
    res.status(500).json({ error: 'Webhook secret not configured.' });
    return;
  }

  const rawBody = await readRawBody(req);
  const v4Signature = getHeader(req, 'flutterwave-signature');
  const v3Hash = getHeader(req, 'verif-hash');

  let signatureValid = false;
  if (v4Signature && rawBody.length > 0) {
    const expectedBase64 = crypto
      .createHmac('sha256', expectedHash)
      .update(rawBody)
      .digest('base64');
    signatureValid = timingSafeMatch(expectedBase64, v4Signature);
  } else if (v3Hash) {
    signatureValid = timingSafeMatch(v3Hash, expectedHash);
  }

  if (!signatureValid) {
    res.status(401).json({ error: 'Invalid webhook signature.' });
    return;
  }

  let payload: {
    type?: string;
    event?: string;
    data?: { tx_ref?: string; reference?: string; status?: string };
  } = {};
  try {
    payload = JSON.parse(rawBody.toString('utf8')) as typeof payload;
  } catch {
    res.status(400).json({ error: 'Invalid JSON payload.' });
    return;
  }

  console.info('Flutterwave webhook received on Vercel:', {
    event: typeof (payload.type || payload.event) === 'string' ? (payload.type || payload.event) : 'unknown',
    reference:
      typeof (payload.data?.reference || payload.data?.tx_ref) === 'string'
        ? (payload.data?.reference || payload.data?.tx_ref)
        : 'unknown',
    status: typeof payload.data?.status === 'string' ? payload.data.status : 'unknown',
  });

  res.status(200).json({ received: true });
}
