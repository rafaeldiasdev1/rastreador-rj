// Acesso do servidor ao Traccar com a conta de administrador (nunca vai para o app)
export function traccarAdmin(env: (k: string) => string) {
  const base = env("TRACCAR_URL").replace(/\/+$/, "");
  const auth = "Basic " + btoa(env("TRACCAR_ADMIN_EMAIL") + ":" + env("TRACCAR_ADMIN_SENHA"));
  // deno-lint-ignore no-explicit-any
  return async (path: string, init: { method?: string; json?: unknown } = {}): Promise<any> => {
    const r = await fetch(base + path, {
      method: init.method,
      headers: { Authorization: auth, Accept: "application/json", ...(init.json !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
    });
    if (!r.ok) throw new Error(`Traccar ${r.status}: ${(await r.text().catch(() => "")).slice(0, 140)}`);
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  };
}
