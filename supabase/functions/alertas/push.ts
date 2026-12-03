// RJ Domótica · notificações push no celular e motor de alertas do rastreador
// As chaves VAPID são geradas na primeira vez e ficam em segredos_internos (nunca saem do servidor).
import webpush from "npm:web-push@3.6.7";
import { traccarAdmin } from "./traccar.ts";

// deno-lint-ignore no-explicit-any
type Obj = Record<string, any>;

export interface Ctx {
  // deno-lint-ignore no-explicit-any
  db: any;
  env: (k: string) => string;
  json: (d: unknown, s?: number) => Response;
  traccarOn: () => boolean;
}

// tipo → texto, ajuste que liga/desliga no app e janela (segundos) para não repetir o mesmo aviso
export const TIPOS: Record<string, { titulo: (n: string) => string; corpo: (n: string, h: string, x?: string) => string; pref: string | null; janela: number; rotulo: string }> = {
  ign_on: { rotulo: "Ignição ligada", titulo: () => "Carro ligado", corpo: (n, h) => `${n} · ${h}`, pref: "ign", janela: 20 },
  ign_off: { rotulo: "Ignição desligada", titulo: () => "Carro desligado", corpo: (n, h) => `${n} · ${h}`, pref: "ign", janela: 20 },
  cerca: { rotulo: "Saiu da cerca virtual", titulo: () => "Saiu da cerca virtual", corpo: (n, h, x) => x ? `${n} saiu da cerca "${x}" · ${h}` : `${n} saiu da área marcada · ${h}`, pref: "cerca", janela: 60 },
  cerca_in: { rotulo: "Entrou na cerca virtual", titulo: () => "Entrou na cerca virtual", corpo: (n, h, x) => x ? `${n} entrou na cerca "${x}" · ${h}` : `${n} entrou na área marcada · ${h}`, pref: "cerca", janela: 60 },
  bat: { rotulo: "Alimentação cortada", titulo: () => "⚠️ Bateria desconectada", corpo: (n, h) => `O rastreador do ${n} perdeu a alimentação do veículo. Possível tentativa de retirada · ${h}`, pref: "bat", janela: 600 },
  bat_baixa: { rotulo: "Bateria do rastreador baixa", titulo: () => "Bateria do rastreador baixa", corpo: (n, h) => `${n} · ${h}`, pref: "bat", janela: 3600 },
  vib: { rotulo: "Vibração / reboque", titulo: () => "⚠️ Vibração detectada", corpo: (n, h) => `${n}: movimento ou impacto suspeito · ${h}`, pref: "vib", janela: 300 },
  sos: { rotulo: "SOS", titulo: () => "🚨 SOS acionado", corpo: (n, h) => `${n} · ${h}`, pref: null, janela: 120 },
  parado: { rotulo: "Carro parado há dias", titulo: () => "Carro parado há dias", corpo: (n, h, x) => `${n} está desligado há ${x || "vários"} dias. Ligue o carro por uns minutos para a bateria não descarregar · ${h}`, pref: "bat", janela: 86400 },
};
export const ALERTAS_PADRAO = { parado_ativo: true, parado_dias: 5 };

const horaSP = (d: Date) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(d);

export function criarPush(c: Ctx) {
  const { db, env, json } = c;
  let vapidOk = false;

  async function vapid() {
    const { data } = await db.from("segredos_internos").select("valor").eq("chave", "vapid").maybeSingle();
    let k = data?.valor ? JSON.parse(data.valor) : null;
    if (!k) {
      const g = webpush.generateVAPIDKeys();
      k = { publica: g.publicKey, privada: g.privateKey };
      await db.from("segredos_internos").upsert({ chave: "vapid", valor: JSON.stringify(k) }, { onConflict: "chave", ignoreDuplicates: true });
      const { data: again } = await db.from("segredos_internos").select("valor").eq("chave", "vapid").single();
      k = JSON.parse(again.valor);
    }
    if (!vapidOk) { webpush.setVapidDetails("https://app.rjdomotica.com", k.publica, k.privada); vapidOk = true; }
    return k as { publica: string; privada: string };
  }

  async function nomeDoVeiculo(deviceId: number): Promise<string> {
    const { data } = await db.from("veiculos").select("marca,modelo,placa").eq("traccar_device_id", deviceId).maybeSingle();
    if (data) return [data.marca, data.modelo].filter(Boolean).join(" ") + (data.placa ? " · " + data.placa : "");
    return "seu veículo";
  }

  // grava o alerta e envia o push aos aparelhos que enxergam esse veículo
  async function alertar(deviceId: number, tipo: string, opt: { origem?: string; quando?: Date; detalhe?: Obj; semLimite?: boolean; extra?: string } = {}) {
    const def = TIPOS[tipo]; if (!def) return { ok: false, motivo: "tipo desconhecido" };
    const origem = opt.origem || "traccar";
    const quando = opt.quando || new Date();
    if (!opt.semLimite) {
      const desde = new Date(Date.now() - def.janela * 1000).toISOString();
      const { count } = await db.from("alertas_log").select("id", { count: "exact", head: true }).eq("device_id", deviceId).eq("tipo", tipo).eq("origem", origem).gte("criado_em", desde);
      if (count) return { ok: true, repetido: true, enviados: 0 };
    }
    const velho = Date.now() - quando.getTime() > 20 * 60000; // não avisa o que já passou faz tempo
    const { data: log } = await db.from("alertas_log").insert({ device_id: deviceId, tipo, origem, detalhe: { ...(opt.detalhe || {}), ...(velho ? { antigo: true } : {}) } }).select("id").single();
    if (velho) return { ok: true, antigo: true, enviados: 0 };

    await vapid();
    const nome = await nomeDoVeiculo(deviceId);
    const { data: subs } = await db.from("push_inscricoes").select("*").contains("device_ids", [deviceId]);
    const payload = JSON.stringify({
      titulo: def.titulo(nome), corpo: def.corpo(nome, horaSP(quando), opt.extra),
      tag: `${tipo}-${deviceId}`, tipo, url: "./#alertas", quando: quando.getTime(),
    });
    let enviados = 0;
    for (const s of subs || []) {
      if (def.pref && s.prefs && s.prefs[def.pref] === false) continue;
      if (await enviar(s, payload)) enviados++;
    }
    if (log?.id) await db.from("alertas_log").update({ enviados }).eq("id", log.id);
    return { ok: true, enviados };
  }

  async function enviar(s: Obj, payload: string): Promise<boolean> {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600, urgency: "high" });
      await db.from("push_inscricoes").update({ ultimo_envio_em: new Date().toISOString(), falhas: 0 }).eq("id", s.id);
      return true;
    } catch (e) {
      const st = (e as { statusCode?: number }).statusCode;
      if (st === 404 || st === 410) await db.from("push_inscricoes").delete().eq("id", s.id);
      else {
        console.error("push falhou", st, (e as Error).message);
        if ((s.falhas || 0) + 1 >= 8) await db.from("push_inscricoes").delete().eq("id", s.id);
        else await db.from("push_inscricoes").update({ falhas: (s.falhas || 0) + 1 }).eq("id", s.id);
      }
      return false;
    }
  }

  // ---------------- o app do cliente ----------------
  // O app prova quem é com um token curto do Traccar; só assim recebe alertas dos veículos daquela conta.
  async function veiculosDoToken(token: string): Promise<number[]> {
    if (!c.traccarOn()) throw new Error("Servidor do rastreador ainda não configurado.");
    const r = await fetch(env("TRACCAR_URL").replace(/\/+$/, "") + "/api/devices", { headers: { Authorization: "Bearer " + token, Accept: "application/json" } });
    if (!r.ok) {
      console.error("token Traccar recusado", r.status, (await r.text().catch(() => "")).slice(0, 160));
      throw new Error(`Não foi possível confirmar sua conta (servidor do rastreador respondeu ${r.status}).`);
    }
    const l = await r.json();
    return (l as Obj[]).map((d) => Number(d.id)).filter(Boolean);
  }
  const prefsLimpas = (p: Obj = {}) => ({ ign: p.ign !== false, cerca: p.cerca !== false, bat: p.bat !== false, vib: p.vib !== false, bloq: p.bloq !== false });

  async function publico(req: Request) {
    if (req.method === "GET") return json({ ok: true, chave: (await vapid()).publica });
    const b: Obj = await req.json().catch(() => ({}));
    switch (b.acao) {
      case "chave":
        return json({ ok: true, chave: (await vapid()).publica });
      case "inscrever": {
        const s = b.sub || {};
        if (!s.endpoint || !s.keys?.p256dh || !s.keys?.auth || !b.token) return json({ erro: "Dados incompletos." }, 400);
        if (!/^https:\/\//.test(s.endpoint)) return json({ erro: "Endereço de notificação inválido." }, 400);
        const ids = await veiculosDoToken(String(b.token));
        if (!ids.length) return json({ erro: "Nenhum veículo nesta conta." }, 400);
        await db.from("push_inscricoes").upsert({
          endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth, device_ids: ids,
          prefs: prefsLimpas(b.prefs), user_agent: String(b.ua || "").slice(0, 200), falhas: 0,
        }, { onConflict: "endpoint" });
        return json({ ok: true, veiculos: ids.length });
      }
      case "prefs": {
        if (!b.endpoint) return json({ erro: "Dados incompletos." }, 400);
        await db.from("push_inscricoes").update({ prefs: prefsLimpas(b.prefs) }).eq("endpoint", b.endpoint);
        return json({ ok: true });
      }
      case "teste": {
        await vapid();
        const { data: s } = await db.from("push_inscricoes").select("*").eq("endpoint", b.endpoint || "").maybeSingle();
        if (!s) return json({ erro: "Este aparelho ainda não ativou as notificações." }, 404);
        const nome = s.device_ids?.length ? await nomeDoVeiculo(s.device_ids[0]) : "seu veículo";
        const ok = await enviar(s, JSON.stringify({ titulo: "Notificações ativadas", corpo: `Você vai receber os alertas do ${nome} aqui.`, tag: "teste", tipo: "teste", url: "./#alertas", quando: Date.now() }));
        return json({ ok, erro: ok ? undefined : "Não foi possível enviar. Ative de novo." });
      }
      case "remover":
        if (b.endpoint) await db.from("push_inscricoes").delete().eq("endpoint", b.endpoint);
        return json({ ok: true });
      default:
        return json({ erro: "Ação desconhecida." }, 400);
    }
  }

  // ---------------- o Traccar avisando ----------------
  // J16 (GT06), medido em 03/12/2026: não manda tensão (`power`) nem alarme de corte; manda `charge`
  // (alimentação ligada) e `batteryLevel` (16 a 100, em degraus). O sensor de impacto chega como
  // alarme 0xF2, que o Traccar traduz como "accident".
  function classificarAlarme(a: string | undefined): string | null {
    switch (a) {
      case "powerCut": case "powerOff": return "bat";
      case "vibration": case "tampering": case "movement": case "tow": case "shock": case "accident": case "collision": return "vib";
      case "lowBattery": case "lowPower": return "bat_baixa";
      case "sos": return "sos";
      default: return null;
    }
  }
  const quandoDe = (o: Obj | undefined) => { const t = o?.eventTime || o?.fixTime || o?.deviceTime || o?.serverTime; const d = t ? new Date(t) : new Date(); return isNaN(d.getTime()) ? new Date() : d; };

  async function traccarAviso(req: Request) {
    const k = new URL(req.url).searchParams.get("k") || "";
    const { data } = await db.from("segredos_internos").select("valor").eq("chave", "traccar_hook").single();
    if (!data || k !== data.valor) return json({ erro: "não autorizado" }, 401);
    const b: Obj = await req.json().catch(() => ({}));
    const feitos: string[] = [];
    const f = async (dev: number, tipo: string, q: Date, det: Obj, extra?: string) => { const r = await alertar(dev, tipo, { quando: q, detalhe: det, extra }); feitos.push(tipo + (r.repetido ? "(repetido)" : "")); };

    if (b.event) {
      // aviso de evento: {event, position?, geofence?}
      const e = b.event, p = b.position || {}, dev = Number(e.deviceId);
      if (!dev) return json({ ok: true, ignorado: true });
      const q = quandoDe(e);
      let tipo: string | null = null;
      if (e.type === "ignitionOn") tipo = "ign_on";
      else if (e.type === "ignitionOff") tipo = "ign_off";
      else if (e.type === "geofenceExit") tipo = "cerca";
      else if (e.type === "geofenceEnter") tipo = "cerca_in";
      else if (e.type === "alarm") tipo = classificarAlarme(e.attributes?.alarm || p.attributes?.alarm);
      let extra: string | undefined;
      if ((tipo === "cerca" || tipo === "cerca_in") && c.traccarOn()) {
        // a cerca criada no app guarda se o cliente quer ser avisado ao sair, ao entrar ou nos dois
        const gid = Number(e.geofenceId || b.geofence?.id);
        let avisar = "ambos";
        try {
          const g = ((await traccarAdmin(env)(`/api/geofences?deviceId=${dev}`)) as Obj[]).find((x) => x.id === gid);
          if (g) { extra = g.name; avisar = g.attributes?.avisar || "ambos"; }
        } catch (_) { /* segue sem o nome */ }
        if ((avisar === "saida" && tipo === "cerca_in") || (avisar === "entrada" && tipo === "cerca")) tipo = null;
      }
      if (tipo) await f(dev, tipo, q, { evento: e.type, alarme: e.attributes?.alarm || p.attributes?.alarm }, extra);
    } else if ((b.position || b).deviceId && (b.position || b).attributes) {
      // aviso de posição (Traccar 6 com forward.type=json manda {position, device}): rede de segurança,
      // porque o GT06 às vezes manda o corte só como atributo
      const pos = b.position || b;
      const dev = Number(pos.deviceId), a = pos.attributes, q = quandoDe(pos);
      const tipo = classificarAlarme(a.alarm);
      if (tipo) await f(dev, tipo, q, { alarme: a.alarm, origem_pos: true });
      if (typeof a.charge === "boolean" || typeof a.ignition === "boolean") {
        const { data: ant } = await db.from("alerta_estado").select("charge,ultima_ignicao,parado_avisado_em").eq("device_id", dev).maybeSingle();
        const agora = new Date();
        const novo: Obj = { device_id: dev, atualizado_em: agora.toISOString() };
        if (typeof a.charge === "boolean") novo.charge = a.charge;
        if (a.ignition === true) { novo.ultima_ignicao = q.toISOString(); novo.parado_avisado_em = null; }
        else if (a.ignition === false && !ant?.ultima_ignicao) novo.ultima_ignicao = q.toISOString(); // primeira vez: começa a contar daqui
        if (typeof a.charge === "boolean" && ant && ant.charge === true && a.charge === false && tipo !== "bat") await f(dev, "bat", q, { charge: false });
        // carro parado há muitos dias: o J16 não mede a bateria do carro, então avisa pelo tempo com a ignição desligada
        if (a.ignition === false && ant?.ultima_ignicao && !ant.parado_avisado_em) {
          const { data: cf } = await db.from("configuracoes").select("valor").eq("chave", "alertas_config").maybeSingle();
          const cfg = { ...ALERTAS_PADRAO, ...(cf?.valor || {}) };
          const dias = Math.floor((agora.getTime() - new Date(ant.ultima_ignicao).getTime()) / 86400000);
          if (cfg.parado_ativo && dias >= Number(cfg.parado_dias)) {
            await f(dev, "parado", agora, { dias, desde: ant.ultima_ignicao }, String(dias));
            novo.parado_avisado_em = agora.toISOString();
          }
        }
        await db.from("alerta_estado").upsert(novo);
      }
      // o J16 não manda alarme de bateria baixa: avisa quando está sem alimentação e a bateria interna cai a 20% ou menos
      if (a.charge === false && typeof a.batteryLevel === "number" && a.batteryLevel <= 20 && tipo !== "bat_baixa") {
        await f(dev, "bat_baixa", q, { batteryLevel: a.batteryLevel });
      }
    }
    return json({ ok: true, feitos });
  }

  // ---------------- painel admin ----------------
  async function resumoAdmin() {
    const { data: h } = await db.from("segredos_internos").select("valor").eq("chave", "traccar_hook").maybeSingle();
    const { count: aparelhos } = await db.from("push_inscricoes").select("id", { count: "exact", head: true });
    const { data: ult } = await db.from("alertas_log").select("device_id,tipo,origem,enviados,criado_em").order("criado_em", { ascending: false }).limit(15);
    return { aparelhos: aparelhos || 0, hook: h?.valor || "", ultimos: ult || [], tipos: Object.entries(TIPOS).map(([k, v]) => ({ k, rotulo: v.rotulo })) };
  }

  return { publico, traccarAviso, alertar, resumoAdmin, vapid, veiculosDoToken };
}
