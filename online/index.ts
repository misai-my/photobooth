import { createClient } from "npm:@supabase/supabase-js@2";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const files = db.storage.from("booth-photos");
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, x-booth-key", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const hash = async (s: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");
const must = <T>(r: { data: T; error: unknown }) => { if (r.error) throw r.error; return r.data; };

async function isBooth(req: Request) {
  const key = req.headers.get("x-booth-key") ?? "";
  if (key.length < 40) return false;
  const row = must(await db.from("booth_settings").select("key_hash").eq("id", 1).maybeSingle());
  return !!row && row.key_hash === await hash(key);
}
async function cleanUp() {
  const old = must(await db.from("booth_photos").select("id").lt("expires_at", new Date().toISOString()).limit(100)) ?? [];
  if (!old.length) return;
  must(await files.remove(old.map((p) => `${p.id}.jpg`)));
  must(await db.from("booth_photos").delete().in("id", old.map((p) => p.id)));
}
const findPhoto = async (id: unknown) => typeof id === "string" && UUID.test(id)
  ? must(await db.from("booth_photos").select("id, event, host").eq("id", id).gt("expires_at", new Date().toISOString()).maybeSingle()) : null;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return out({ error: "Use POST" }, 405);
  const q = new URL(req.url).searchParams;
  try {
    switch (q.get("a")) {
      case "claim": { // the first booth sets the key; every later booth has to bring the same one
        const key = req.headers.get("x-booth-key") ?? "";
        if (key.length < 40) return out({ error: "Bad key" }, 400);
        const { error } = await db.from("booth_settings").insert({ id: 1, key_hash: await hash(key) });
        if (!error) return out({ ok: true });
        return await isBooth(req) ? out({ ok: true }) : out({ error: "Already set up" }, 409);
      }
      case "upload": {
        if (!await isBooth(req)) return out({ error: "Not allowed" }, 401);
        const id = q.get("id") ?? "", body = new Uint8Array(await req.arrayBuffer());
        if (!UUID.test(id) || body.length > 5242880 || body[0] !== 0xff || body[1] !== 0xd8) return out({ error: "Bad photo" }, 400);
        must(await files.upload(`${id}.jpg`, body, { contentType: "image/jpeg", upsert: true }));
        must(await db.from("booth_photos").upsert({ id, event: (q.get("event") ?? "").slice(0, 80), host: (q.get("host") ?? "").slice(0, 80) }));
        await cleanUp().catch((e) => console.error("clean up", e));
        return out({ ok: true });
      }
      case "leads": {
        if (!await isBooth(req)) return out({ error: "Not allowed" }, 401);
        return out(must(await db.from("booth_leads").select("created_at, event, name, contact, marketing").order("created_at", { ascending: false }).limit(1000)));
      }
      case "info": {
        const p = await findPhoto((await req.json()).id);
        return p ? out({ event: p.event, host: p.host }) : out({ error: "Not found" }, 404);
      }
      case "lead": {
        const b = await req.json(), p = await findPhoto(b.id);
        if (!p) return out({ error: "Not found" }, 404);
        const name = String(b.name ?? "").trim(), contact = String(b.contact ?? "").trim();
        if (!name || name.length > 80 || contact.length < 5 || contact.length > 120) return out({ error: "Check your details" }, 400);
        const { count, error } = await db.from("booth_leads").select("id", { count: "exact", head: true }).eq("photo_id", p.id);
        if (error) throw error;
        if ((count ?? 0) >= 60) return out({ error: "Too many downloads" }, 429);
        must(await db.from("booth_leads").insert({ photo_id: p.id, event: p.event, name, contact, marketing: b.marketing === true }));
        return out({ url: must(await files.createSignedUrl(`${p.id}.jpg`, 600))!.signedUrl });
      }
      default: return out({ error: "Unknown request" }, 400);
    }
  } catch (e) { console.error(e); return out({ error: "Something went wrong" }, 500); }
});
