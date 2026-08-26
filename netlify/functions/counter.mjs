// Netlify Function：为"羊的前任"按物品分开计数
// 使用 @netlify/blobs 存储
// GET  /.netlify/functions/counter        → 返回全部计数
// POST /.netlify/functions/counter        → body { item: "金元宝" } → 该物品+1，返回全部计数

import { getStore } from '@netlify/blobs';

const STORE_NAME = 'yang-ex-counts';

export default async (req, context) => {
  const store = getStore(STORE_NAME);

  // 读取当前全部计数
  async function readAll() {
    const result = await store.list();
    const blobs = (result && result.blobs) || [];
    const counts = {};
    for (const blob of blobs) {
      const key = blob.key;
      const v = await store.get(key);
      counts[key] = parseInt(v || '0', 10) || 0;
    }
    return counts;
  }

  try {
    if (req.method === 'GET') {
      const counts = await readAll();
      return json({ ok: true, counts });
    }

    if (req.method === 'POST') {
      const body = await readBody(req);
      const item = (body && body.item || '').trim();
      if (!item) return json({ ok: false, error: '缺少 item' }, 400);

      const cur = parseInt((await store.get(item)) || '0', 10) || 0;
      const next = cur + 1;
      await store.set(item, String(next));

      const counts = await readAll();
      return json({ ok: true, item, count: next, counts });
    }

    return json({ ok: false, error: '不支持的请求方法' }, 405);
  } catch (err) {
    return json({ ok: false, error: String(err && err.message || err) }, 500);
  }
};

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' }
  });
}

async function readBody(req) {
  try {
    const text = await req.text();
    return text ? JSON.parse(text) : {};
  } catch (e) {
    return {};
  }
}

export const config = {
  path: '/.netlify/functions/counter'
};
