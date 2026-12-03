// RJ Domótica · Bloqueio de emergência por palavra secreta (WhatsApp e página pública)
// Regras de segurança:
//  - as palavras só existem como código criptografado (PBKDF2); ninguém, nem a equipe, consegue ler;
//  - qualquer falha responde igual (não revela se a placa existe nem se a palavra errou);
//  - palavra de coação bloqueia em silêncio, responde de forma neutra e NÃO avisa o telefone do cliente;
//  - o corte só acontece abaixo de 20 km/h (limite do próprio rastreador), com reenvio automático a cada minuto.
// deno-lint-ignore-file no-explicit-any
type Obj = Record<string, any>;
export type Ctx = {
  db: any; env: (k: string) => string; json: (d: unknown, s?: number) => Response;
  traccarOn: () => boolean; traccar: (p: string, o?: RequestInit) => Promise<any>;
  registrar: (cliente_id: string | null, tipo: string, detalhe: string, autor?: string) => Promise<void>;
  config: () => Promise<Obj>; URL_SB: string;
};

const LIMITE_KMH = 20;
const VALIDADE_PEDIDO_H = 6;
const MSG_FALHA = "Não foi possível confirmar os dados. Confira a placa e a palavra secreta e tente de novo. Se continuar, ligue para a RJ Domótica.";
const MSG_COACAO = "Recebemos a sua solicitação e ela será analisada pela nossa equipe. Retornaremos em breve.";
const PROIBIDAS = ["123456", "1234567", "12345678", "senha123", "bloquear", "emergencia", "socorro", "roubo", "assalto", "rjdomotica"];

// ---------------- palavras: normalização e código criptografado ----------------
export const normalizar = (s: string) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const deb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function derivar(txt: string, sal: Uint8Array) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(txt), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: sal as BufferSource, iterations: 100000 }, k, 256));
}
export async function gerarHash(palavra: string) {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  return `v1$${b64(sal)}$${b64(await derivar(normalizar(palavra), sal))}`;
}
async function confere(palavra: string, guardado: string | null) {
  // sempre faz a conta, mesmo sem palavra guardada, para o tempo de resposta não revelar nada
  const [, s, h] = (guardado || "v1$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=").split("$");
  const a = await derivar(normalizar(palavra), deb64(s)), b = deb64(h);
  let d = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ (b[i] ?? 0);
  return !!guardado && d === 0;
}
export function validarPalavra(p: string, rotulo = "A palavra secreta") {
  const n = normalizar(p);
  if (n.length < 6) throw new Error(`${rotulo} precisa ter pelo menos 6 letras ou números.`);
  if (n.length > 60) throw new Error(`${rotulo} pode ter no máximo 60 caracteres.`);
  if (PROIBIDAS.includes(n.replace(/\s/g, "")) || /^(.)\1+$/.test(n)) throw new Error(`${rotulo} é muito fácil de adivinhar. Escolha outra.`);
}

// ---------------- placa ----------------
export const normPlaca = (s: unknown) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const placaValida = (p: string) => /^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(p);

export function criarEmergencia(c: Ctx) {
  const { db, env, traccar } = c;
  const ip = (req: Request) => (req.headers.get("cf-connecting-ip") || (req.headers.get("x-forwarded-for") || "").split(",")[0] || "").trim() || "desconhecido";

  // ---------------- envio de mensagens ----------------
  async function zapTexto(para: string, texto: string) {
    if (!(env("WHATSAPP_TOKEN") && env("WHATSAPP_PHONE_ID"))) return false;
    try {
      const r = await fetch(`https://graph.facebook.com/v21.0/${env("WHATSAPP_PHONE_ID")}/messages`, {
        method: "POST", headers: { Authorization: "Bearer " + env("WHATSAPP_TOKEN"), "Content-Type": "application/json" },
        body: JSON.stringify({ messaging_product: "whatsapp", to: para, type: "text", text: { body: texto, preview_url: false } }),
      });
      return r.ok;
    } catch { return false; }
  }
  async function zapModelo(para: string, modelo: string | undefined, params: string[]) {
    if (!(env("WHATSAPP_TOKEN") && env("WHATSAPP_PHONE_ID") && modelo && para)) return false;
    try {
      const r = await fetch(`https://graph.facebook.com/v21.0/${env("WHATSAPP_PHONE_ID")}/messages`, {
        method: "POST", headers: { Authorization: "Bearer " + env("WHATSAPP_TOKEN"), "Content-Type": "application/json" },
        body: JSON.stringify({ messaging_product: "whatsapp", to: para, type: "template", template: { name: modelo, language: { code: "pt_BR" }, components: [{ type: "body", parameters: params.map((t) => ({ type: "text", text: String(t || "-").replace(/[\n\t]+/g, " ").slice(0, 900) })) }] } }),
      });
      return r.ok;
    } catch { return false; }
  }
  async function emailSimples(para: string[], assunto: string, texto: string) {
    if (!(env("RESEND_API_KEY") && env("EMAIL_REMETENTE")) || !para.length) return false;
    const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#111">${texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\n/g, "<br>")}</div>`;
    try {
      const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + env("RESEND_API_KEY"), "Content-Type": "application/json" },
        body: JSON.stringify({ from: env("EMAIL_REMETENTE"), to: para, subject: assunto, html, ...(env("EMAIL_RESPOSTA") ? { reply_to: env("EMAIL_RESPOSTA") } : {}) }) });
      return r.ok;
    } catch { return false; }
  }
  async function avisarEquipe(assunto: string, texto: string) {
    const cfg = await c.config();
    const { data: ads } = await db.from("admins").select("user_id");
    const emails: string[] = [];
    for (const a of ads || []) { const { data: u } = await db.auth.admin.getUserById(a.user_id); if (u?.user?.email) emails.push(u.user.email); }
    const fones: string[] = ((cfg.emergencia_avisos || {}).whatsapp || []).map((f: string) => f.replace(/\D/g, "")).filter(Boolean);
    await emailSimples(emails, assunto, texto);
    for (const f of fones) await zapModelo(f.length <= 11 ? "55" + f : f, (cfg.whatsapp_templates || {}).emergencia, ["Equipe RJ", "veículo", assunto + " · " + texto.replace(/\s+/g, " ").slice(0, 600)]);
  }
  async function avisarCliente(cli: Obj, placa: string, situacao: string) {
    const cfg = await c.config();
    await emailSimples([cli.email], "RJ Domótica · Alerta de segurança do seu veículo " + placa, `Olá, ${String(cli.nome).split(" ")[0]}!\n\n${situacao}\n\nSe não foi você, entre em contato com a RJ Domótica agora.`);
    await zapModelo(String(cli.whatsapp || "").replace(/\D/g, ""), (cfg.whatsapp_templates || {}).emergencia, [String(cli.nome).split(" ")[0], placa, situacao]);
  }

  // ---------------- estado do veículo no Traccar ----------------
  async function estado(deviceId: number) {
    const pos = (await traccar(`/api/positions?deviceId=${deviceId}`).catch(() => []))[0];
    const dev = (await traccar(`/api/devices?id=${deviceId}`).catch(() => []))[0];
    return { vel: Math.round((pos?.speed || 0) * 1.852), bloqueado: !!pos?.attributes?.blocked, online: dev?.status === "online", lat: pos?.latitude, lon: pos?.longitude };
  }
  const linkMapa = (e: Obj) => (e?.lat ? `https://maps.google.com/?q=${e.lat},${e.lon}` : "");

  // tenta executar o bloqueio agora; devolve a situação
  async function tentar(ped: Obj, veic: Obj): Promise<{ situacao: string; est?: Obj }> {
    if (!c.traccarOn() || !veic.traccar_device_id) return { situacao: "sem_servidor" };
    let est: Obj;
    try { est = await estado(veic.traccar_device_id); } catch { return { situacao: "sem_servidor" }; }
    if (est.bloqueado) { await db.from("emergencia_pedidos").update({ status: "concluido", detalhe: "Bloqueio confirmado pelo rastreador" }).eq("id", ped.id); return { situacao: "bloqueado", est }; }
    if (!est.online) return { situacao: "offline", est };
    if (est.vel >= LIMITE_KMH) return { situacao: "em_movimento", est };
    if (ped.ultima_tentativa && Date.now() - Date.parse(ped.ultima_tentativa) < 75000) return { situacao: "enviado", est };
    try {
      await traccar("/api/commands/send", { method: "POST", body: JSON.stringify({ deviceId: veic.traccar_device_id, type: "engineStop", attributes: {} }) });
    } catch (e) { return { situacao: "erro:" + (e as Error).message.slice(0, 120), est }; }
    await db.from("emergencia_pedidos").update({ tentativas: (ped.tentativas || 0) + 1, ultima_tentativa: new Date().toISOString() }).eq("id", ped.id);
    return { situacao: "enviado", est };
  }
  const textoSituacao = (s: string, placa: string) => {
    const fim = "\n\nAcione também a polícia (190). Depois, apague esta conversa.";
    if (s === "bloqueado") return `✅ O veículo ${placa} já está bloqueado.${fim}`;
    if (s === "enviado") return `✅ Comando de bloqueio enviado ao veículo ${placa}. Avisamos aqui quando ele confirmar.${fim}`;
    if (s === "em_movimento") return `⏳ O veículo ${placa} está em movimento. Por segurança o corte só acontece abaixo de 20 km/h. Vamos executar sozinhos assim que ele reduzir e avisamos aqui.${fim}`;
    if (s === "offline") return `⏳ O rastreador do ${placa} está sem comunicação agora. Vamos tentar automaticamente assim que ele voltar e avisamos aqui.${fim}`;
    return `Pedido registrado para o veículo ${placa}. Nossa equipe foi avisada e vai atuar.${fim}`;
  };

  // ---------------- pedido de bloqueio (WhatsApp e página) ----------------
  async function registrarFalha(canal: string, origem: string, placa: string, motivo: string, cliente_id: string | null, veiculo_id: string | null, ipTxt: string | null) {
    await db.from("emergencia_pedidos").insert({ canal, origem, placa, resultado: "falha_" + motivo, status: "encerrado", cliente_id, veiculo_id, ip: ipTxt });
  }
  async function processar(canal: "whatsapp" | "pagina", origem: string, placaTxt: string, palavra: string, ipTxt: string | null): Promise<{ tipo: "ok" | "coacao" | "falha"; texto: string }> {
    const placa = normPlaca(placaTxt);
    // limite por origem: 5 erros em 30 min bloqueiam a origem por um tempo
    const desde = new Date(Date.now() - 30 * 60e3).toISOString();
    const { count: erros } = await db.from("emergencia_pedidos").select("id", { count: "exact", head: true }).eq("origem", origem).like("resultado", "falha%").gte("created_at", desde);
    if ((erros || 0) >= 5) return { tipo: "falha", texto: MSG_FALHA };
    if (!placaValida(placa) || normalizar(palavra).length < 3) { await registrarFalha(canal, origem, placa, "formato", null, null, ipTxt); return { tipo: "falha", texto: MSG_FALHA }; }

    const { data: veic } = await db.from("veiculos").select("*").eq("placa", placa).maybeSingle();
    const { data: cli } = veic ? await db.from("clientes").select("*").eq("id", veic.cliente_id).maybeSingle() : { data: null };
    const { data: cred } = cli ? await db.from("emergencia_credenciais").select("*").eq("cliente_id", cli.id).maybeSingle() : { data: null };
    const elegivel = !!(veic && cli && cred?.palavra_hash && cli.emergencia_ativa && veic.ativo && ["ativo", "bloqueado"].includes(cli.status));
    const travado = !!(cred?.travado_ate && Date.parse(cred.travado_ate) > Date.now());

    // faz sempre as duas conferências (tempo igual em qualquer caso)
    const okPalavra = await confere(palavra, elegivel ? cred.palavra_hash : null);
    const okCoacao = await confere(palavra, elegivel && cli.coacao_ativa ? cred.coacao_hash : null);

    if (!elegivel || travado || (!okPalavra && !okCoacao)) {
      await registrarFalha(canal, origem, placa, !veic ? "placa" : !elegivel ? "sem_opcao" : travado ? "travado" : "palavra", cli?.id || null, veic?.id || null, ipTxt);
      if (elegivel && !travado) {
        const falhas = (cred.falhas || 0) + 1;
        await db.from("emergencia_credenciais").update(falhas >= 8 ? { falhas: 0, travado_ate: new Date(Date.now() + 15 * 60e3).toISOString() } : { falhas }).eq("cliente_id", cli.id);
        if (falhas === 3) await avisarEquipe(`Tentativas erradas de bloqueio de emergência · ${placa}`, `Houve 3 tentativas com palavra errada para o veículo ${placa} (${cli.nome}). Canal: ${canal}. Origem: ${origem}. Pode ser o cliente errando ou alguém tentando adivinhar.`);
      }
      return { tipo: "falha", texto: MSG_FALHA };
    }

    const coacao = okCoacao && !okPalavra;
    await db.from("emergencia_credenciais").update({ falhas: 0, travado_ate: null }).eq("cliente_id", cli.id);
    const { data: ped } = await db.from("emergencia_pedidos").insert({ canal, origem, placa, cliente_id: cli.id, veiculo_id: veic.id, coacao, resultado: coacao ? "coacao" : "palavra_correta", status: "aberto", ip: ipTxt }).select().single();
    const r = await tentar(ped, veic);
    await db.from("emergencia_pedidos").update({ detalhe: r.situacao }).eq("id", ped.id);
    await c.registrar(cli.id, coacao ? "emergencia_coacao" : "emergencia", `Pedido de bloqueio de emergência pelo ${canal === "whatsapp" ? "WhatsApp" : "site"} · ${placa} · ${coacao ? "PALAVRA DE COAÇÃO" : "palavra correta"} · ${r.situacao}`, "emergência");
    const mapa = linkMapa(r.est || {});
    if (coacao) {
      await avisarEquipe(`⚠ COAÇÃO · ${placa} · ${cli.nome}`, `PALAVRA DE COAÇÃO usada para o veículo ${placa} (cliente ${cli.nome}, WhatsApp ${cli.whatsapp}).\nO cliente pode estar sendo ameaçado.\nNÃO ligue nem escreva para o telefone de origem (${origem}) nem para o cliente: quem estiver com ele pode perceber.\nO bloqueio foi iniciado em silêncio (situação: ${r.situacao}).\n${mapa ? "Localização: " + mapa + "\n" : ""}Acione a polícia (190) com a placa e a localização.`);
      return { tipo: "coacao", texto: MSG_COACAO };
    }
    await avisarEquipe(`Bloqueio de emergência · ${placa} · ${cli.nome}`, `Pedido de bloqueio de emergência para ${placa} (${cli.nome}). Canal: ${canal}. Origem: ${origem}. Situação: ${r.situacao}.${mapa ? "\nLocalização: " + mapa : ""}`);
    await avisarCliente(cli, placa, `Recebemos um pedido de bloqueio de emergência do seu veículo ${placa} (situação: ${r.situacao === "bloqueado" ? "bloqueado" : r.situacao === "enviado" ? "comando enviado" : "aguardando condições seguras"}).`);
    return { tipo: "ok", texto: textoSituacao(r.situacao, placa) };
  }

  // ---------------- reenvio automático (chamado a cada minuto enquanto houver pedido aberto) ----------------
  async function tick() {
    const { data: abertos } = await db.from("emergencia_pedidos").select("*").eq("status", "aberto").order("created_at");
    let concluidos = 0, expirados = 0;
    for (const ped of abertos || []) {
      try {
        const { data: veic } = await db.from("veiculos").select("*").eq("id", ped.veiculo_id).maybeSingle();
        const { data: cli } = await db.from("clientes").select("*").eq("id", ped.cliente_id).maybeSingle();
        if (!veic || !cli) { await db.from("emergencia_pedidos").update({ status: "encerrado" }).eq("id", ped.id); continue; }
        if (Date.now() - Date.parse(ped.created_at) > VALIDADE_PEDIDO_H * 3600e3) {
          await db.from("emergencia_pedidos").update({ status: "expirado", detalhe: "Sem confirmação em " + VALIDADE_PEDIDO_H + " h" }).eq("id", ped.id);
          await avisarEquipe(`Bloqueio sem confirmação · ${ped.placa}`, `O pedido de bloqueio de ${ped.placa} (${cli.nome}) não teve confirmação do rastreador em ${VALIDADE_PEDIDO_H} horas. Verifique o veículo manualmente.`);
          expirados++; continue;
        }
        const r = await tentar(ped, veic);
        if (r.situacao === "bloqueado") {
          concluidos++;
          await c.registrar(cli.id, ped.coacao ? "emergencia_coacao" : "emergencia", `Bloqueio de emergência confirmado · ${ped.placa}`, "emergência");
          const mapa = linkMapa(r.est || {});
          await avisarEquipe(`Veículo bloqueado · ${ped.placa}`, `O rastreador confirmou o bloqueio de ${ped.placa} (${cli.nome}).${mapa ? "\nLocalização: " + mapa : ""}${ped.coacao ? "\n(Pedido feito com palavra de COAÇÃO.)" : ""}`);
          if (!ped.coacao) {
            if (ped.canal === "whatsapp") await zapTexto(ped.origem, `✅ Veículo ${ped.placa} bloqueado. O motor não deve mais dar partida. Acione a polícia (190) e, depois, apague esta conversa.`);
            await avisarCliente(cli, ped.placa, `O veículo ${ped.placa} foi bloqueado com sucesso.`);
          }
        } else if (r.situacao.startsWith("erro:") && !ped.detalhe?.startsWith("erro:")) {
          await db.from("emergencia_pedidos").update({ detalhe: r.situacao }).eq("id", ped.id);
          await avisarEquipe(`Falha ao enviar o bloqueio · ${ped.placa}`, `Não foi possível enviar o comando ao rastreador de ${ped.placa} (${cli.nome}): ${r.situacao}. O sistema continua tentando por até ${VALIDADE_PEDIDO_H} horas.`);
        }
      } catch (e) { console.error("tick emergência", e); }
    }
    return { abertos: (abertos || []).length, concluidos, expirados };
  }

  // ---------------- palavras do cliente ----------------
  async function definirPalavras(cliente_id: string, palavra: string, coacao?: string | null) {
    const { data: cli } = await db.from("clientes").select("*").eq("id", cliente_id).single();
    if (!cli.emergencia_ativa) throw new Error("O bloqueio de emergência não está contratado para este cliente.");
    validarPalavra(palavra);
    let hc: string | null = null;
    if (cli.coacao_ativa) {
      if (!coacao) throw new Error("Defina também a palavra de coação.");
      validarPalavra(coacao, "A palavra de coação");
      if (normalizar(coacao) === normalizar(palavra)) throw new Error("A palavra de coação precisa ser diferente da palavra secreta.");
      hc = await gerarHash(coacao);
    }
    const hp = await gerarHash(palavra);
    const { error } = await db.from("emergencia_credenciais").upsert({ cliente_id, palavra_hash: hp, coacao_hash: hc, falhas: 0, travado_ate: null, atualizado_em: new Date().toISOString() });
    if (error) throw new Error(error.message);
    await c.registrar(cliente_id, "emergencia_palavras", cli.coacao_ativa ? "Cliente definiu a palavra secreta e a palavra de coação" : "Cliente definiu a palavra secreta", "cliente");
  }

  // ---------------- rotas ----------------
  async function pagina(req: Request) {
    const b: Obj = await req.json().catch(() => ({}));
    if (b.site) return c.json({ ok: true, tipo: "falha", mensagem: MSG_FALHA }); // campo-isca
    const origem = ip(req);
    const r = await processar("pagina", origem, String(b.placa || ""), String(b.palavra || "").slice(0, 80), origem);
    return c.json({ ok: true, tipo: r.tipo === "coacao" ? "ok" : r.tipo, mensagem: r.texto });
  }

  async function assinaturaOk(raw: string, req: Request) {
    const seg = env("WHATSAPP_APP_SECRET");
    if (!seg) return true; // sem o segredo do aplicativo não dá para conferir; a conversa continua protegida pela palavra
    const sig = (req.headers.get("x-hub-signature-256") || "").replace(/^sha256=/, "");
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(seg), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)));
    return [...mac].map((x) => x.toString(16).padStart(2, "0")).join("") === sig;
  }
  const MENU = "Olá! Este é o canal de emergência da RJ Domótica.\n\nPara *bloquear seu veículo*, envie a palavra BLOQUEAR.\nPara outros assuntos, fale com a nossa equipe pelo atendimento de sempre.";
  const eGatilho = (t: string) => /^(bloquear|bloqueio|bloqueia|emergencia|socorro|roubo|roubaram|assalto|furto|furtaram)\b/.test(normalizar(t));

  async function whatsapp(req: Request) {
    if (req.method === "GET") {
      const u = new URL(req.url);
      const { data } = await db.from("segredos_internos").select("valor").eq("chave", "whatsapp_verify").maybeSingle();
      if (u.searchParams.get("hub.mode") === "subscribe" && data && u.searchParams.get("hub.verify_token") === data.valor) {
        return new Response(u.searchParams.get("hub.challenge") || "", { status: 200, headers: { "Content-Type": "text/plain" } });
      }
      return new Response("forbidden", { status: 403 });
    }
    const raw = await req.text();
    if (!(await assinaturaOk(raw, req))) return new Response("assinatura inválida", { status: 401 });
    let corpo: Obj = {}; try { corpo = JSON.parse(raw); } catch { return c.json({ ok: true }); }
    const msgs: Obj[] = [];
    for (const e of corpo.entry || []) for (const ch of e.changes || []) for (const m of ch.value?.messages || []) msgs.push(m);
    for (const m of msgs) {
      try { await conversa(m); } catch (e) { console.error("whatsapp", e); }
    }
    return c.json({ ok: true });
  }

  async function conversa(m: Obj) {
    const de = String(m.from || "").replace(/\D/g, "");
    if (!de) return;
    const texto = m.type === "text" ? String(m.text?.body || "").trim() : "";
    // ignora mensagens velhas e repetidas (a Meta reenvia quando a resposta demora)
    if (m.timestamp && Date.now() / 1000 - Number(m.timestamp) > 300) return;
    const { data: cv } = await db.from("emergencia_conversas").select("*").eq("telefone", de).maybeSingle();
    if (cv?.ultima_msg && cv.ultima_msg === m.id) return;
    const salvar = (d: Obj) => db.from("emergencia_conversas").upsert({ telefone: de, ultima_msg: m.id, atualizado_em: new Date().toISOString(), ...d });
    const viva = cv && Date.now() - Date.parse(cv.atualizado_em) < 10 * 60e3;

    if (!texto) { await salvar({ etapa: viva ? cv.etapa : "menu", placa: viva ? cv.placa : null, falhas: viva ? cv.falhas : 0 }); await zapTexto(de, "Envie a resposta em texto, por favor. Para recomeçar, escreva BLOQUEAR."); return; }
    if (/^(cancelar|cancela|sair)$/.test(normalizar(texto))) { await db.from("emergencia_conversas").delete().eq("telefone", de); await zapTexto(de, "Pedido cancelado. Para recomeçar, escreva BLOQUEAR."); return; }

    if (eGatilho(texto) && !(viva && cv.etapa === "palavra")) {
      await salvar({ etapa: "placa", placa: null, falhas: 0 });
      await zapTexto(de, "🚨 *Bloqueio de emergência · RJ Domótica*\n\nEnvie a *placa* do veículo (ex.: ABC1D23).\nPara cancelar, escreva CANCELAR.");
      return;
    }
    if (viva && cv.etapa === "placa") {
      const placa = normPlaca(texto);
      if (!placaValida(placa)) {
        const falhas = (cv.falhas || 0) + 1;
        if (falhas >= 3) { await db.from("emergencia_conversas").delete().eq("telefone", de); await zapTexto(de, MSG_FALHA); return; }
        await salvar({ falhas }); await zapTexto(de, "Não entendi a placa. Envie só a placa, por exemplo ABC1D23."); return;
      }
      await salvar({ etapa: "palavra", placa, falhas: 0 });
      await zapTexto(de, "Agora envie a sua *palavra secreta*.");
      return;
    }
    if (viva && cv.etapa === "palavra") {
      await db.from("emergencia_conversas").delete().eq("telefone", de);
      const r = await processar("whatsapp", de, cv.placa || "", texto.slice(0, 80), null);
      await zapTexto(de, r.texto);
      return;
    }
    // fora de uma conversa: responde o menu no máximo uma vez a cada 6 horas
    if (!cv || Date.now() - Date.parse(cv.atualizado_em) > 6 * 3600e3) { await salvar({ etapa: "menu", placa: null, falhas: 0 }); await zapTexto(de, MENU); }
    else await salvar({});
  }

  // ---------------- ações do painel ----------------
  async function statusCliente(cliente_id: string) {
    const { data: cred } = await db.from("emergencia_credenciais").select("palavra_hash, coacao_hash, falhas, travado_ate, atualizado_em").eq("cliente_id", cliente_id).maybeSingle();
    return { tem_palavra: !!cred?.palavra_hash, tem_coacao: !!cred?.coacao_hash, atualizado_em: cred?.atualizado_em || null, travado_ate: cred?.travado_ate || null };
  }
  async function remover(cliente_id: string) {
    await db.from("emergencia_credenciais").delete().eq("cliente_id", cliente_id);
  }
  async function cancelarPedido(id: string, autor: string) {
    const { data: p } = await db.from("emergencia_pedidos").select("*").eq("id", id).single();
    await db.from("emergencia_pedidos").update({ status: "encerrado", detalhe: "Encerrado manualmente por " + autor }).eq("id", id).eq("status", "aberto");
    if (p?.cliente_id) await c.registrar(p.cliente_id, "emergencia", `Pedido de emergência de ${p.placa} encerrado manualmente`, autor);
  }
  return { pagina, whatsapp, tick, definirPalavras, statusCliente, remover, cancelarPedido, emailSimples, zapModelo, avisarEquipe };
}
