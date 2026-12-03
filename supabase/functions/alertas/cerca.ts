// RJ Domótica · cerca virtual: o cliente cria, edita e apaga pelo app; o servidor grava no Traccar.
// Limites e liberação ficam em configuracoes.cerca_config (editável no painel admin).
import { traccarAdmin } from "./traccar.ts";

// deno-lint-ignore no-explicit-any
type Obj = Record<string, any>;

export const CERCA_PADRAO = { ativa: true, max_por_veiculo: 3, raio_min: 50, raio_max: 5000, raio_padrao: 200 };

export interface CtxCerca {
  // deno-lint-ignore no-explicit-any
  db: any;
  env: (k: string) => string;
  json: (d: unknown, s?: number) => Response;
  veiculosDoToken: (t: string) => Promise<number[]>;
}

export function criarCerca(c: CtxCerca) {
  const { db, env, json } = c;
  const tr = () => traccarAdmin(env);

  async function config() {
    const { data } = await db.from("configuracoes").select("valor").eq("chave", "cerca_config").maybeSingle();
    return { ...CERCA_PADRAO, ...(data?.valor || {}) };
  }
  const doArea = (a: string) => {
    const m = /CIRCLE\s*\(\s*(-?[\d.]+)\s+(-?[\d.]+)\s*,\s*([\d.]+)\s*\)/i.exec(a || "");
    return m ? { lat: +m[1], lon: +m[2], raio: +m[3] } : null;
  };
  async function listar(dev: number) {
    const g: Obj[] = await tr()(`/api/geofences?deviceId=${dev}`);
    return g.map((x) => ({ id: x.id, nome: x.name, avisar: x.attributes?.avisar || "ambos", ...doArea(x.area) })).filter((x) => x.lat != null);
  }

  async function publico(req: Request) {
    const b: Obj = await req.json().catch(() => ({}));
    if (!b.token) return json({ erro: "Entre no app de novo." }, 401);
    const ids = await c.veiculosDoToken(String(b.token));
    const dev = Number(b.device_id) || ids[0];
    if (!ids.includes(dev)) return json({ erro: "Veículo não encontrado nesta conta." }, 403);
    const cfg = await config();

    switch (b.acao) {
      case "listar":
        return json({ ok: true, config: cfg, cercas: cfg.ativa ? await listar(dev) : [] });

      case "salvar": {
        if (!cfg.ativa) return json({ erro: "A cerca virtual não está disponível no momento." }, 403);
        const nome = String(b.nome || "").trim().slice(0, 40);
        const lat = Number(b.lat), lon = Number(b.lon), raio = Math.round(Number(b.raio));
        const avisar = ["saida", "entrada", "ambos"].includes(b.avisar) ? b.avisar : "saida";
        if (!nome) return json({ erro: "Dê um nome à cerca." }, 400);
        if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) return json({ erro: "Posição inválida." }, 400);
        if (!(raio >= cfg.raio_min && raio <= cfg.raio_max)) return json({ erro: `O raio deve ficar entre ${cfg.raio_min} e ${cfg.raio_max} metros.` }, 400);
        const atuais = await listar(dev);
        const dados = { name: nome, description: `app · veículo ${dev}`, area: `CIRCLE (${lat.toFixed(6)} ${lon.toFixed(6)}, ${raio})`, attributes: { avisar, origem: "app" } };
        if (b.id) {
          const ex = atuais.find((x) => x.id === Number(b.id));
          if (!ex) return json({ erro: "Cerca não encontrada." }, 404);
          await tr()(`/api/geofences/${ex.id}`, { method: "PUT", json: { id: ex.id, ...dados } });
        } else {
          if (atuais.length >= cfg.max_por_veiculo) return json({ erro: `Limite de ${cfg.max_por_veiculo} cercas por veículo.` }, 400);
          const g = await tr()("/api/geofences", { method: "POST", json: dados });
          try { await tr()("/api/permissions", { method: "POST", json: { deviceId: dev, geofenceId: g.id } }); }
          catch (e) { await tr()(`/api/geofences/${g.id}`, { method: "DELETE" }).catch(() => {}); throw e; }
        }
        return json({ ok: true });
      }

      case "remover": {
        const ex = (await listar(dev)).find((x) => x.id === Number(b.id));
        if (!ex) return json({ erro: "Cerca não encontrada." }, 404);
        await tr()(`/api/geofences/${ex.id}`, { method: "DELETE" });
        return json({ ok: true });
      }
      default:
        return json({ erro: "Ação desconhecida." }, 400);
    }
  }
  return { publico, config };
}
