-- RJ Domótica · Bloqueio de emergência por palavra secreta + contratos com assinatura digital (02/12/2026)
-- As palavras NUNCA ficam em texto: só o código criptografado (PBKDF2), em tabela que o painel não consegue ler.

-- 1. Opções por cliente (o microfone já existe: clientes.escuta_liberada)
alter table public.clientes add column if not exists emergencia_ativa boolean not null default false;
alter table public.clientes add column if not exists coacao_ativa boolean not null default false;

-- 2. Palavras (somente a função da API, com chave de serviço, lê e grava)
create table if not exists public.emergencia_credenciais (
  cliente_id uuid primary key references public.clientes(id) on delete cascade,
  palavra_hash text,
  coacao_hash text,
  falhas integer not null default 0,
  travado_ate timestamptz,
  atualizado_em timestamptz not null default now()
);
alter table public.emergencia_credenciais enable row level security;

-- 3. Estado da conversa do WhatsApp (BLOQUEAR → placa → palavra)
create table if not exists public.emergencia_conversas (
  telefone text primary key,
  etapa text not null,
  placa text,
  veiculo_id uuid,
  falhas integer not null default 0,
  atualizado_em timestamptz not null default now()
);
alter table public.emergencia_conversas enable row level security;

-- 4. Pedidos de emergência (histórico; o painel só lê)
create table if not exists public.emergencia_pedidos (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  cliente_id uuid references public.clientes(id) on delete set null,
  veiculo_id uuid references public.veiculos(id) on delete set null,
  canal text not null check (canal in ('whatsapp','pagina','painel')),
  origem text,
  placa text,
  coacao boolean not null default false,
  resultado text not null,
  status text not null default 'encerrado' check (status in ('aberto','concluido','expirado','encerrado')),
  tentativas integer not null default 0,
  ultima_tentativa timestamptz,
  detalhe text,
  ip text
);
create index if not exists emergencia_pedidos_status_idx on public.emergencia_pedidos (status) where status = 'aberto';
create index if not exists emergencia_pedidos_cliente_idx on public.emergencia_pedidos (cliente_id, created_at desc);
alter table public.emergencia_pedidos enable row level security;
drop policy if exists admin_le on public.emergencia_pedidos;
create policy admin_le on public.emergencia_pedidos for select to authenticated using ((select public.is_admin()));

-- 5. Contratos assinados
create table if not exists public.contratos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  os_id uuid references public.ordens_servico(id) on delete set null,
  veiculo_ids uuid[] not null default '{}',
  modelo_versao text,
  opcoes jsonb not null default '{}'::jsonb,
  texto_final text not null,
  dados jsonb not null default '{}'::jsonb,
  hash_documento text not null,
  status text not null default 'pendente' check (status in ('pendente','assinado','cancelado')),
  criado_em timestamptz not null default now(),
  criado_por text,
  assinado_em timestamptz,
  assinante_nome text,
  assinante_documento text,
  assinatura_path text,
  assinatura_ip text,
  assinatura_agente text,
  pdf_path text,
  hash_pdf text
);
create index if not exists contratos_cliente_idx on public.contratos (cliente_id, criado_em desc);
alter table public.contratos enable row level security;
drop policy if exists admin_le on public.contratos;
create policy admin_le on public.contratos for select to authenticated using ((select public.is_admin()));

-- 6. Links individuais (contrato / definir palavras). Só o código criptografado do link fica guardado.
create table if not exists public.links_cliente (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  tipo text not null check (tipo in ('contrato','palavras')),
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  contrato_id uuid references public.contratos(id) on delete cascade,
  expira_em timestamptz not null,
  usado_em timestamptz,
  criado_por text,
  created_at timestamptz not null default now()
);
alter table public.links_cliente enable row level security;

-- 7. Pasta privada dos contratos em PDF e das assinaturas
insert into storage.buckets (id, name, public) values ('contratos', 'contratos', false) on conflict (id) do nothing;

-- 8. Reenvio do bloqueio de emergência: enquanto houver pedido aberto, a API é chamada a cada minuto
create or replace function public.chamar_emergencia_tick()
returns void language plpgsql security definer set search_path to '' as $function$
begin
  if exists (select 1 from public.emergencia_pedidos where status = 'aberto') then
    perform net.http_post(
      url := 'https://xpafmvjlwgmhmvhfsqrg.supabase.co/functions/v1/api/emergencia-tick',
      headers := jsonb_build_object('Content-Type', 'application/json',
                                    'x-cron-secret', (select valor from public.segredos_internos where chave = 'cron')),
      body := '{}'::jsonb, timeout_milliseconds := 55000);
  end if;
end; $function$;
select cron.schedule('emergencia-tick', '* * * * *', 'select public.chamar_emergencia_tick()');

-- 9. Chave que a Meta usa para confirmar o endereço do webhook do WhatsApp (gerada aqui, exibida no painel)
insert into public.segredos_internos (chave, valor) values ('whatsapp_verify', encode(gen_random_bytes(18), 'hex')) on conflict (chave) do nothing;
