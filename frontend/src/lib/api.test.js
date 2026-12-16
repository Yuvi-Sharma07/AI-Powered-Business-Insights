import { describe, expect, it } from 'vitest';
import { readErrorDetail } from './api';

const response = (body, init) => new Response(body, init);

describe('readErrorDetail', () => {
  it('returns a FastAPI string detail', async () => {
    const r = response(JSON.stringify({ detail: 'SQL security check failed' }), { status: 400 });
    expect(await readErrorDetail(r, 'Failed')).toBe('SQL security check failed');
  });

  it('joins FastAPI validation errors', async () => {
    const r = response(JSON.stringify({ detail: [{ msg: 'field required' }, { msg: 'not a string' }] }), { status: 422 });
    expect(await readErrorDetail(r, 'Failed')).toBe('field required; not a string');
  });

  it('falls back to the HTTP status for non-JSON bodies such as proxy error pages', async () => {
    const r = response('<html>Bad gateway</html>', { status: 502, statusText: 'Bad Gateway' });
    expect(await readErrorDetail(r, 'Upload failed')).toBe('Upload failed (HTTP 502 Bad Gateway)');
  });
});
