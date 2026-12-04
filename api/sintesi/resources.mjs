import { handleResourcesRequest } from '../../server/resources-core.mjs';

export default async function handler(req, res) {
  const ip =
    (typeof req.headers['x-forwarded-for'] === 'string' && req.headers['x-forwarded-for'].split(',')[0].trim()) ||
    req.socket?.remoteAddress ||
    'unknown';

  const result = await handleResourcesRequest({
    method: req.method,
    headers: req.headers || {},
    body: req.body ?? null,
    ip
  });

  res.statusCode = result.status;
  for (const [k, v] of Object.entries(result.headers)) {
    res.setHeader(k, v);
  }
  res.end(result.body);
}
