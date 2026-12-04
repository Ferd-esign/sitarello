import { handleResourcesRequest } from '../../server/resources-core.mjs';

export async function handler(event) {
  const ip =
    event.headers?.['x-nf-client-connection-ip'] ||
    event.headers?.['x-forwarded-for']?.split(',')[0]?.trim() ||
    'unknown';

  const result = await handleResourcesRequest({
    method: event.httpMethod,
    headers: event.headers || {},
    body: event.body || null,
    ip
  });

  return {
    statusCode: result.status,
    headers: result.headers,
    body: result.body
  };
}
