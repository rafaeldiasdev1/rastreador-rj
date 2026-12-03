// RJ Domótica · alertas do rastreador e notificações push
// Rotas:
//   GET|POST /alertas/push          o app do cliente (chave pública, ativar, ajustar, testar, desativar)
//   POST     /alertas/cerca         o app: listar, criar, editar e apagar cercas virtuais
//   POST     /alertas/traccar?k=... o Traccar avisa eventos e posições (gera alertas e envia o push)
//   POST     /alertas/admin         painel: resumo e simulação de alertas (exige administrador)
import { createClient } from "npm:@supabase/supabase-js@2";
import { criarPush } from "./push.ts";
import { criarCerca } from "./cerca.ts";

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const db = createClient(URL_SB, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const env = (k: string) => (Deno.env.get(k) || "").trim();
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const traccarOn = () => !!(env("TRACCAR_URL") && env("TRACCAR_ADMIN_EMAIL") && env("TRACCAR_ADMIN_SENHA"));
const push = criarPush({ db, env, json, traccarOn });
const cerca = criarCerca({ db, env, json, veiculosDoToken: push.veiculosDoToken });

async function adminDe(req: Request) {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data } = await db.auth.getUser(token);
  if (!data?.user) return null;
  const { data: a } = await db.from("admins").select("user_id").eq("user_id", data.user.id).maybeSingle();
  return a ? data.user : null;
}

async function admin(req: Request) {
  const user = await adminDe(req);
  if (!user) return json({ erro: "Acesso restrito ao administrador." }, 401);
  // deno-lint-ignore no-explicit-any
  const b: Record<string, any> = await req.json().catch(() => ({}));
  switch (b.acao) {
    case "resumo":
      return json({ ok: true, ...(await push.resumoAdmin()), url_evento: `${URL_SB}/functions/v1/alertas/traccar?k=` });
    case "simular": {
      const { data: v } = await db.from("veiculos").select("traccar_device_id,placa").eq("id", b.veiculo_id).single();
      if (!v?.traccar_device_id) return json({ erro: "Este veículo ainda não está sincronizado com o rastreador." }, 400);
      const r = await push.alertar(v.traccar_device_id, String(b.tipo), { origem: "simulado", semLimite: true });
      await db.from("historico").insert({ cliente_id: null, tipo: "alerta_simulado", detalhe: `${b.tipo} · ${v.placa}`, autor: user.email || "admin" });
      return json({ ok: true, ...r });
    }
    default:
      return json({ erro: "Ação desconhecida." }, 400);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const rota = new URL(req.url).pathname.split("/").filter(Boolean).pop();
  try {
    if (rota === "push") return await push.publico(req);
    if (rota === "cerca") return await cerca.publico(req);
    if (rota === "traccar") return await push.traccarAviso(req);
    if (rota === "admin") return await admin(req);
    return json({ ok: true, servico: "RJ Domótica · alertas" });
  } catch (e) {
    console.error(e);
    return json({ erro: (e as Error).message }, 500);
  }
});
