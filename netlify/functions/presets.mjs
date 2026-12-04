import { getStore } from "@netlify/blobs";

const H = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
};
const MAX_BYTES = 400_000;
const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const WEEK_RE = /^\d{4}-\d{2}-\d{2}$/;
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: H });

const validCoords = (c) =>
  Array.isArray(c) && c.length >= 1 && c.length <= 500 &&
  c.every((p) => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]));

// chỉ giữ các trường cần thiết của một tuyến đường
function cleanRoad(r) {
  if (!r || typeof r.id !== "string" || !validCoords(r.coords)) return null;
  return {
    id: r.id.slice(0, 80),
    name: String(r.name || "").slice(0, 120),
    district: String(r.district || "").slice(0, 120),
    thresholdMm: Number.isFinite(Number(r.thresholdMm)) ? Number(r.thresholdMm) : 45,
    sensitivity: Number.isFinite(Number(r.sensitivity)) ? Number(r.sensitivity) : 1.35,
    enabled: r.enabled !== false,
    manualCm: r.manualCm == null || !Number.isFinite(Number(r.manualCm)) ? null : Number(r.manualCm),
    snapped: !!r.snapped,
    weekly: !!r.weekly,
    coords: r.coords
  };
}
const cleanRoads = (arr) => (Array.isArray(arr) ? arr.slice(0, 200).map(cleanRoad).filter(Boolean) : []);

export default async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: H });
  const store = getStore("floodle-presets");

  if (req.method === "GET") {
    const week = new URL(req.url).searchParams.get("week") || "";
    if (!WEEK_RE.test(week)) return json({ error: "bad week" }, 400);
    const doc = await store.get("week:" + week, { type: "json" });
    return json(doc || {});
  }

  if (req.method === "POST") {
    const text = await req.text();
    if (text.length > MAX_BYTES) return json({ error: "too large" }, 413);
    let body;
    try { body = JSON.parse(text); } catch { return json({ error: "bad json" }, 400); }

    if (body && body.action === "saveDay" && WEEK_RE.test(body.weekKey || "") && DAYS.includes(body.dayKey) && body.day) {
      const rain = Number(body.day.rainfallMm), tide = Number(body.day.tideMeters);
      if (!Number.isFinite(rain) || !Number.isFinite(tide)) return json({ error: "bad numbers" }, 400);
      const key = "week:" + body.weekKey;
      const doc = (await store.get(key, { type: "json" })) || { weekKey: body.weekKey, days: {}, weeklyRoads: [] };
      doc.days = doc.days || {};
      doc.days[body.dayKey] = {
        rainfallMm: Math.max(0, Math.min(500, rain)),
        tideMeters: Math.max(0, Math.min(5, tide)),
        roads: cleanRoads(body.day.roads),
        updatedAt: Date.now()
      };
      if (Array.isArray(body.weeklyRoads)) doc.weeklyRoads = cleanRoads(body.weeklyRoads);
      doc.updatedAt = Date.now();
      await store.setJSON(key, doc);
      return json({ ok: true, updatedAt: doc.updatedAt });
    }
  }
  return json({ error: "bad request" }, 400);
};

export const config = { path: "/api/presets" };
