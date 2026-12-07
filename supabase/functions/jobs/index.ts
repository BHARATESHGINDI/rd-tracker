// "jobs" edge function: push notifications + backups for the RD & Loan Tracker.
// Actions:
//   key            -> public VAPID key (anyone)
//   test           -> send a test notification to the caller's own devices (logged-in user)
//   notify_payment -> tell the customer a payment was recorded (admin)
//   backup_now     -> make a backup now (admin)
//   monthly        -> reminders to every customer with dues this month (cron, x-cron-secret)
//   backup         -> scheduled backup (cron, x-cron-secret)
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const APP_URL = "https://bharateshgindi.github.io/rd-tracker/";
const MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const rupee = (n: number) => "₹" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });

async function secret(key: string) { const { data } = await db.from("app_secrets").select("value").eq("key", key).maybeSingle(); return data?.value as string | undefined; }
async function vapid() {
  let pub = await secret("vapid_public"), priv = await secret("vapid_private");
  if (!pub || !priv) {
    const k = webpush.generateVAPIDKeys();
    await db.from("app_secrets").upsert([{ key: "vapid_public", value: k.publicKey }, { key: "vapid_private", value: k.privateKey }]);
    pub = k.publicKey; priv = k.privateKey;
  }
  webpush.setVapidDetails("mailto:admin@rd-tracker.local", pub, priv);
  return pub;
}
async function fetchAll(table: string) {
  const out: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(table).select("*").range(from, from + 999);
    if (error) throw error; out.push(...data); if (data.length < 1000) break;
  }
  return out;
}
const lastErrors: string[] = [];
async function sendToUser(userId: string, payload: { title: string; body: string; tag?: string }) {
  await vapid();
  const { data: subs } = await db.from("push_subs").select("*").eq("user_id", userId);
  let sent = 0;
  for (const s of subs || []) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ ...payload, url: APP_URL }), { TTL: 86400 });
      sent++;
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) await db.from("push_subs").delete().eq("id", s.id);   // device unsubscribed
      if (lastErrors.length < 5) lastErrors.push(`${e?.statusCode || ""} ${e?.body || e?.message || e}`.slice(0, 200));
    }
  }
  return sent;
}

// ---- India date helpers ----
function todayIST() { const n = new Date(Date.now() + 5.5 * 3600e3); return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate())); }
const ym = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
function schedule(start: string, months: number, dueDay: number) {
  const [y, m] = start.split("-").map(Number), out: { month: string; due: Date }[] = [];
  for (let k = 0; k < months; k++) {
    const f = new Date(Date.UTC(y, m - 1 + k, 1)), dim = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() + 1, 0)).getUTCDate();
    out.push({ month: ym(f), due: new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth(), Math.min(dueDay, dim))) });
  }
  return out;
}
const fmt = (d: Date) => `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`;

async function monthlyReminders() {
  const today = todayIST(), thisMonth = ym(today);
  const [persons, rds, rdp, loans, lp, subs] = await Promise.all([fetchAll("persons"), fetchAll("rds"), fetchAll("rd_payments"), fetchAll("loans"), fetchAll("loan_payments"), fetchAll("push_subs")]);
  const withSubs = new Set(subs.map((s: any) => s.user_id));
  const paidRd = new Set(rdp.map((p: any) => p.rd_id + p.month)), paidLoan = new Set(lp.map((p: any) => p.loan_id + p.month));
  let people = 0, sent = 0;
  for (const p of persons) {
    if (!p.user_id || !withSubs.has(p.user_id)) continue;
    const lines: string[] = [];
    for (const r of rds.filter((x: any) => x.person_id === p.id && !x.closed_on)) {
      const sch = schedule(r.start_date, r.total_months, r.due_day), unpaid = sch.filter(i => !paidRd.has(r.id + i.month));
      const over = unpaid.filter(i => i.due < today), cur = unpaid.find(i => i.month === thisMonth);
      if (cur || over.length) lines.push(`RD ${r.rd_no}: ${rupee(r.monthly_amount)}${cur ? ` due ${fmt(cur.due)}` : ""}${over.length ? ` (${over.length} pending)` : ""}`);
    }
    for (const l of loans.filter((x: any) => x.person_id === p.id && !x.closed_on)) {
      const sch = schedule(l.start_date, l.months, l.due_day), unpaid = sch.filter(i => !paidLoan.has(l.id + i.month));
      const over = unpaid.filter(i => i.due < today), cur = unpaid.find(i => i.month === thisMonth);
      if (cur || over.length) lines.push(`Loan ${l.loan_no}: ${l.loan_type === "interest_only" ? "interest" : "EMI"}${cur ? ` due ${fmt(cur.due)}` : ""}${over.length ? ` (${over.length} pending)` : ""}`);
    }
    if (!lines.length) continue;
    people++;
    sent += await sendToUser(p.user_id, { title: `Payment reminder – ${MON[today.getUTCMonth()]}`, body: `Dear ${p.name}, ${lines.join("; ")}. Please pay on time.`, tag: "monthly" });
  }
  return { people, sent, errors: lastErrors.splice(0) };
}

async function backup(by: string) {
  const tables = ["persons", "rds", "rd_payments", "loans", "loan_payments", "loan_principal_payments", "admins"];
  const data: Record<string, unknown[]> = {};
  for (const t of tables) data[t] = await fetchAll(t);
  const { data: log } = await db.from("activity_log").select("*").order("at", { ascending: false }).limit(5000);
  data.activity_log = log || [];
  const now = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 16).replace(/[:T]/g, "-");
  const name = `backup-${now}.json`;
  const body = JSON.stringify({ created_at: new Date().toISOString(), created_by: by, tables: data });
  const { error } = await db.storage.from("backups").upload(name, new Blob([body], { type: "application/json" }), { contentType: "application/json", upsert: true });
  if (error) throw error;
  // keep the newest 24 backups
  const { data: files } = await db.storage.from("backups").list("", { limit: 1000, sortBy: { column: "name", order: "desc" } });
  const old = (files || []).filter(f => f.name.startsWith("backup-")).slice(24).map(f => f.name);
  if (old.length) await db.storage.from("backups").remove(old);
  return { name, rows: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length])) };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json().catch(() => ({}));
    const action = body.action;
    if (action === "key") return json({ key: await vapid() });

    // scheduled jobs
    if (action === "monthly" || action === "backup") {
      if (req.headers.get("x-cron-secret") !== await secret("cron")) return json({ error: "forbidden" }, 403);
      return json(action === "monthly" ? await monthlyReminders() : await backup("schedule"));
    }

    // user actions
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await db.auth.getUser(token);
    if (!u?.user) return json({ error: "Not logged in" }, 401);
    if (action === "test") return json({ sent: await sendToUser(u.user.id, { title: "Notifications are on ✅", body: "You will get payment reminders and receipts here.", tag: "test" }) });

    const { data: adm } = await db.from("admins").select("user_id").eq("user_id", u.user.id).maybeSingle();
    if (!adm) return json({ error: "Admin only" }, 403);
    if (action === "backup_now") return json(await backup(u.user.email || "admin"));
    if (action === "notify_payment") {
      const table = body.kind === "loan" ? "loan_payments" : body.kind === "principal" ? "loan_principal_payments" : "rd_payments";
      const { data: pm } = await db.from(table).select("*").eq("id", body.payment_id).maybeSingle();
      if (!pm) return json({ error: "payment not found" }, 404);
      const parent = body.kind === "rd" || !body.kind
        ? (await db.from("rds").select("*").eq("id", pm.rd_id).single()).data
        : (await db.from("loans").select("*").eq("id", pm.loan_id).single()).data;
      const { data: p } = await db.from("persons").select("*").eq("id", parent.person_id).single();
      if (!p?.user_id) return json({ sent: 0, reason: "customer has no login" });
      const what = body.kind === "principal" ? `principal for Loan ${parent.loan_no}` : body.kind === "loan" ? `Loan ${parent.loan_no} (${pm.month.slice(0, 7)})` : `RD ${parent.rd_no} (${pm.month.slice(0, 7)})`;
      return json({ sent: await sendToUser(p.user_id, { title: "Payment received ✅", body: `${rupee(pm.amount)} received for ${what} on ${pm.paid_on}. Thank you!`, tag: "pay-" + pm.id }) });
    }
    return json({ error: "unknown action" }, 400);
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
