-- Notificações push no celular + motor de alertas do rastreador

-- Aparelhos que ativaram as notificações no app
create table if not exists public.push_inscricoes (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  device_ids bigint[] not null default '{}',   -- veículos (Traccar) que esse aparelho pode ver
  prefs jsonb not null default '{"ign":true,"cerca":true,"bat":true,"vib":true,"bloq":true}',
  user_agent text,
  falhas int not null default 0,
  criado_em timestamptz not null default now(),
  ultimo_envio_em timestamptz
);
create index if not exists push_inscricoes_devices on public.push_inscricoes using gin (device_ids);

-- Registro de cada alerta gerado (também serve para evitar aviso repetido)
create table if not exists public.alertas_log (
  id bigserial primary key,
  device_id bigint not null,
  tipo text not null,                           -- ign_on, ign_off, cerca, cerca_in, bat, bat_baixa, vib, sos
  origem text not null default 'traccar',       -- traccar | simulado
  detalhe jsonb,
  enviados int not null default 0,
  criado_em timestamptz not null default now()
);
create index if not exists alertas_log_busca on public.alertas_log (device_id, tipo, criado_em desc);

-- Último estado conhecido de cada rastreador (para detectar corte de alimentação)
create table if not exists public.alerta_estado (
  device_id bigint primary key,
  charge boolean,
  atualizado_em timestamptz not null default now()
);

alter table public.push_inscricoes enable row level security;
alter table public.alertas_log enable row level security;
alter table public.alerta_estado enable row level security;

drop policy if exists alertas_log_admin on public.alertas_log;
create policy alertas_log_admin on public.alertas_log for select to authenticated using (public.is_admin());
drop policy if exists push_inscricoes_admin on public.push_inscricoes;
create policy push_inscricoes_admin on public.push_inscricoes for select to authenticated using (public.is_admin());

-- Segredo que o Traccar usa para chamar a API (gerado uma vez)
insert into public.segredos_internos (chave, valor)
values ('traccar_hook', encode(gen_random_bytes(24), 'hex'))
on conflict (chave) do nothing;
