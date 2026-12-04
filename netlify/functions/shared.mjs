import { getStore } from "@netlify/blobs";

const H = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
};
const MAX_BYTES = 600_000; // chặn báo cáo quá lớn (ảnh base64)
const KEEP_MS = 7 * 24 * 3600 * 1000; // chỉ trả báo cáo trong 7 ngày gần nhất

export default async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: H });
  const store = getStore("floodle-reports");

  if (req.method === "GET") {
    const { blobs } = await store.list({ prefix: "report:" });
    const all = await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" })));
    const since = Date.now() - KEEP_MS;
    const out = all.filter((r) => r && new Date(r.reportedAt || 0).getTime() > since);
    return new Response(JSON.stringify(out), { headers: H });
  }

  if (req.method === "POST") {
    const text = await req.text();
    if (text.length > MAX_BYTES) return new Response('{"error":"too large"}', { status: 413, headers: H });
    let body;
    try { body = JSON.parse(text); } catch { return new Response('{"error":"bad json"}', { status: 400, headers: H }); }
    const { action, report } = body || {};
    if (action === "upsert" && report && typeof report.id === "string" && Array.isArray(report.coords)) {
      await store.setJSON("report:" + report.id.slice(0, 80), report); // xóa = upsert với deleted:true
      return new Response('{"ok":true}', { headers: H });
    }
  }
  return new Response('{"error":"bad request"}', { status: 400, headers: H });
};

export const config = { path: "/api/shared" };
