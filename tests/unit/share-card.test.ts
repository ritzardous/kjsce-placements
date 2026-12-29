import assert from 'node:assert/strict';
import test from 'node:test';
import handler from '../../api/share-card.mjs';

async function request(url: string, method = 'GET') {
  const headers = new Map<string, string>();
  const response = {
    statusCode: 200,
    body: undefined as Buffer | string | undefined,
    setHeader(name: string, value: string) { headers.set(name, value); },
    end(body?: Buffer | string) { this.body = body; },
  };
  await handler({ method, url }, response);
  return { ...response, headers };
}

test('share metadata points to distinct artwork and opens the matching app route', async () => {
  const procedures = await request('/share/card?view=procedures');
  const company = await request('/share/card?view=company&year=2027&key=mathco');
  assert.equal(procedures.statusCode, 200);
  assert.equal(company.statusCode, 200);
  assert.match(String(procedures.body), /Company Procedures \| Placd/);
  assert.match(String(procedures.body), /href="\/#procedures"/);
  assert.match(String(company.body), /key=mathco&amp;v=3&amp;image=1/);
  assert.match(String(company.body), /href="\/#2027\/company\/mathco"/);
  for (const result of [procedures, company]) {
    assert.match(String(result.body), /noindex, follow/);
    assert.match(String(result.body), /name="twitter:image"/);
    assert.match(String(result.body), /property="og:image" content="https:\/\/placd\.xyz\/api\/share-card\?/);
  }
  assert.equal((await request('/share/card?view=company&year=2027&key=..%2Fmathco')).statusCode, 404);
  assert.equal((await request('/share/card?view=procedures', 'POST')).statusCode, 405);
});

test('company and procedures artwork render distinct 1200 by 630 PNGs', async () => {
  const images = await Promise.all([
    'view=company&year=2027&key=mathco',
    'view=company&year=2027&key=unlisted-company',
    'view=company&year=2027&key=saint-gobain-india',
    'view=procedures',
  ].map(query => request('/api/share-card?image=1&' + query)));
  for (const result of images) {
    assert.equal(result.headers.get('Content-Type'), 'image/png');
    assert.match(result.headers.get('Cache-Control') ?? '', /s-maxage=86400/);
    assert.ok(Buffer.isBuffer(result.body));
    assert.equal(result.body.readUInt32BE(16), 1200);
    assert.equal(result.body.readUInt32BE(20), 630);
  }
  assert.notDeepEqual(images[0].body, images[1].body);
  assert.notDeepEqual(images[0].body, images[2].body);
  assert.notDeepEqual(images[0].body, images[3].body);
});

test('alumni invitations use a dedicated preview and prefill the contribution editor', async () => {
  const url = '/share/card?view=invite&key=saint-gobain-india';
  const html = String((await request(url)).body);
  assert.match(html, /Share your Saint Gobain India interview experience/);
  assert.match(html, /href="\/#procedures\/contribute\?company=saint-gobain-india&amp;name=Saint\+Gobain\+India"/);
  assert.match(html, /view=invite&amp;key=saint-gobain-india&amp;v=3&amp;image=1/);
  const invite = await request(url + '&image=1');
  const results = await request('/share/card?view=company&year=2027&key=saint-gobain-india&image=1');
  assert.equal(invite.headers.get('Content-Type'), 'image/png');
  assert.match(invite.headers.get('Cache-Control') ?? '', /s-maxage=86400/);
  assert.ok(Buffer.isBuffer(invite.body));
  assert.equal(invite.body.readUInt32BE(16), 1200);
  assert.equal(invite.body.readUInt32BE(20), 630);
  assert.notDeepEqual(invite.body, results.body);
});
