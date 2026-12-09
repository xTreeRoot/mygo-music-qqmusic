/** Exercise song-to-MV resolution in both public source and the shipping bundle. */
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';

for (const entry of ['./index.js', './dist/index.js']) {
  const plugin = await import(entry);
  describe(`song MV: ${entry}`, () => {
    let calls, detail, variants;
    const variant = (filetype, extra = {}) => ({ code: 0, format: 264, filetype,
      freeflow_url: [`http://mv.music.tc.qq.com/${filetype}.mp4?token=a%20b&key=%2F`], ...extra });
    beforeEach(() => {
      const saved = new Map();
      globalThis.host = { t: v => v, storage: { get: k => saved.get(k), set: (k, v) => saved.set(k, v), remove: k => saved.delete(k) } };
      calls = []; detail = { mid: 'song1', mv: { vid: 'mv1' } }; variants = [variant(10), variant(30), variant(20)];
      globalThis.fetch = async (_url, init) => {
        const req = JSON.parse(init.body).req_0; calls.push(req);
        assert.equal(init.headers.Cookie, undefined);
        const data = req.method === 'get_song_detail_yqq' ? { track_info: detail } : { mv1: { mp4: variants } };
        return Response.json({ code: 0, req_0: { code: 0, data } });
      };
    });
    test('ordinary song resolves its returned MV ID and preserves signed query bytes', async () => {
      const result = await plugin.video({ id: 'song1', quality: 'auto' });
      assert.deepEqual(calls.map(c => c.method), ['get_song_detail_yqq', 'GetMvUrls']);
      assert.equal(calls[0].param.song_mid, 'song1');
      assert.equal(calls[1].module, 'gosrf.Stream.MvUrlProxy');
      assert.deepEqual(calls[1].param, { vids: ['mv1'], request_typet: 10001 });
      assert.equal(result.url, 'https://mv.music.tc.qq.com/30.mp4?token=a%20b&key=%2F');
      assert.equal(result.type, 'mp4'); assert.equal(result.headers.Cookie, undefined);
    });
    test('standard chooses the lowest successful variant, higher settings choose the highest', async () => {
      assert.match((await plugin.video({ id: 'song1', quality: 'standard' })).url, /\/10\.mp4/);
      assert.match((await plugin.video({ id: 'song1', quality: 'lossless' })).url, /\/30\.mp4/);
    });
    test('absent MV and mismatched song details stop before the video API', async () => {
      for (const value of [{ mid: 'song1' }, { mid: 'song1', mv: { vid: '' } }, { mid: 'other', mv: { vid: 'mv1' } }]) {
        calls = []; detail = value;
        await assert.rejects(plugin.video({ id: 'song1' }), { code: 'unavailable' });
        assert.equal(calls.length, 1);
      }
    });
    test('invalid song IDs never make a platform request', async () => {
      for (const id of ['', '../song', 'mv:1', 1]) await assert.rejects(plugin.video({ id }), { code: 'unavailable' });
      assert.equal(calls.length, 0);
    });
    test('rejects failed, non-H264, foreign, credential-bearing and empty variants', async () => {
      for (const extra of [{ code: 1000 }, { format: 265 }, { freeflow_url: [] },
        { freeflow_url: ['https://mv.music.tc.qq.com.evil.test/v.mp4'] },
        { freeflow_url: ['https://user@mv.music.tc.qq.com/v.mp4'] }]) {
        variants = [variant(30, extra)];
        await assert.rejects(plugin.video({ id: 'song1' }), { code: 'unavailable' });
      }
    });
    test('returns backup addresses only for the chosen variant and refreshes on the next call', async () => {
      variants = [variant(30, { freeflow_url: ['http://mv6.music.tc.qq.com/a?x=%2F', 'https://mv6.music.tc.qq.com/a?x=%2F'],
        url: ['https://mv.music.tc.qq.com/a?x=%2F'], comm_url: ['https://evil.test/a'] })];
      const first = await plugin.video({ id: 'song1' });
      assert.deepEqual(first.backupUrls, ['https://mv.music.tc.qq.com/a?x=%2F']);
      variants = [variant(30, { freeflow_url: ['https://mv.music.tc.qq.com/refreshed'] })];
      assert.match((await plugin.video({ id: 'song1' })).url, /refreshed$/);
      assert.equal(calls.length, 4);
    });
    test('transport and API errors remain failures', async () => {
      globalThis.fetch = async () => new Response('', { status: 503 });
      await assert.rejects(plugin.video({ id: 'song1' }), /HTTP 503/);
      globalThis.fetch = async () => Response.json({ code: 0, req_0: { code: 104401 } });
      await assert.rejects(plugin.video({ id: 'song1' }), /104401/);
    });
  });
}
