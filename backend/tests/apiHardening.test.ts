import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import app from '../src/index';

const withServer = async (run: (baseUrl: string) => Promise<void>) => {
  const server = http.createServer(app);
  await new Promise<void>((resolvePromise) => server.listen(0, '127.0.0.1', resolvePromise));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    await run(baseUrl);
  } finally {
    await new Promise<void>((resolvePromise, reject) =>
      server.close((err) => (err ? reject(err) : resolvePromise())),
    );
  }
};

test('GET /api/health returns ok and hides x-powered-by with security headers', async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.ok(res.headers.get('x-content-type-options'));
    const body = (await res.json()) as { status: string; service: string };
    assert.equal(body.status, 'ok');
    assert.equal(body.service, 'coram-api');
  });
});

test('unknown /api routes and removed debug route return JSON 404', async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(res.status, 404);
    const body = (await res.json()) as { error: string };
    assert.equal(typeof body.error, 'string');

    const protectedRes = await fetch(`${baseUrl}/api/protected`);
    assert.equal(protectedRes.status, 404);
  });
});

test('disabled legacy endpoints return 410 Gone', async () => {
  await withServer(async (baseUrl) => {
    for (const path of ['/api/cases', '/api/chat', '/api/upload']) {
      const res = await fetch(`${baseUrl}${path}`);
      assert.equal(res.status, 410, path);
    }
  });
});

test('protected endpoints reject missing Bearer token with 401', async () => {
  await withServer(async (baseUrl) => {
    for (const path of ['/api/firms', '/api/clients', '/api/matters', '/api/tasks', '/api/work-items', '/api/diary']) {
      const res = await fetch(`${baseUrl}${path}`);
      assert.equal(res.status, 401, path);
    }
  });
});

test('malformed JSON body returns 400 JSON error without stack leak', async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/firms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid json',
    });
    assert.equal(res.status, 400);
    const body = (await res.json()) as { error: string };
    assert.equal(body.error, 'Malformed JSON request body.');
  });
});

test('disallowed CORS origin returns 403 JSON error', async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://evil.example.com' },
    });
    assert.equal(res.status, 403);
    const body = (await res.json()) as { error: string };
    assert.match(body.error, /origin/i);
  });
});

test('validateRequest handles Zod v4 issues and passes trimmed output', async () => {
  const { validateRequest } = await import('../src/middleware/validate');
  const { firmSchema } = await import('../src/schemas/firmSchema');

  let capturedBody: unknown = null;
  let capturedStatus = 0;
  let capturedJson: unknown = null;
  let nextCalled = false;

  const middleware = validateRequest(firmSchema);

  // Invalid payload
  const badReq = { body: { name: ' ' } } as any;
  const badRes = {
    status(code: number) {
      capturedStatus = code;
      return badRes;
    },
    json(payload: unknown) {
      capturedJson = payload;
      return badRes;
    },
  } as any;
  middleware(badReq, badRes, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(capturedStatus, 400);
  const badPayload = capturedJson as { error: string; issues: Array<{ field: string; message: string }> };
  assert.equal(typeof badPayload.error, 'string');
  assert.ok(Array.isArray(badPayload.issues) && badPayload.issues.length > 0);

  // Valid payload with surrounding whitespace
  const goodReq = { body: { name: '  Ejike Efobi & Co.  ' } } as any;
  middleware(goodReq, badRes, () => {
    nextCalled = true;
    capturedBody = goodReq.body;
  });
  assert.equal(nextCalled, true);
  assert.deepEqual(capturedBody, { name: 'Ejike Efobi & Co.' });
});

test('migration 005 hardening SECURITY DEFINER functions pin search_path and revoke PUBLIC', () => {
  const sql = readFileSync(resolve(process.cwd(), 'migrations/005_security_and_hardening.sql'), 'utf8');
  const internalOnly = new Set([
    'validate_and_touch_firm',
    'set_client_updated_at',
    'assign_matter_reference',
    'set_task_updated_at',
  ]);

  const functions = [...sql.matchAll(
    /CREATE OR REPLACE FUNCTION chambers\.([a-z_][a-z0-9_]*)\([\s\S]*?\$function\$;/gi,
  )];
  assert.ok(functions.length >= 10);

  for (const match of functions) {
    const fnName = match[1]!;
    const def = match[0];
    if (/SECURITY DEFINER/i.test(def)) {
      assert.match(def, /SET search_path = chambers, pg_temp/i, fnName);
      assert.match(def, /SET row_security = off/i, fnName);
    }
    assert.ok(
      sql.includes(`REVOKE ALL ON FUNCTION chambers.${fnName}(`),
      `${fnName} must revoke PUBLIC execution`,
    );
    if (!internalOnly.has(fnName)) {
      assert.ok(
        sql.includes(`GRANT EXECUTE ON FUNCTION chambers.${fnName}(`),
        `${fnName} must grant authenticated execution`,
      );
    }
  }

  assert.match(sql, /REVOKE UPDATE ON chambers\.matters FROM anon, authenticated;/i);
  assert.match(sql, /matter_parties_firm_client_idx/i);
  assert.match(sql, /DROP INDEX IF EXISTS chambers\.matters_firm_reference_idx/i);
});
