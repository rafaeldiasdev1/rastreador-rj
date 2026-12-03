-- Aviso de carro parado há muitos dias (bateria do carro pode descarregar).
-- O J16 não mede a tensão da bateria do veículo, então o aviso se baseia em quanto tempo a ignição ficou desligada.
alter table public.alerta_estado add column if not exists ultima_ignicao timestamptz;
alter table public.alerta_estado add column if not exists parado_avisado_em timestamptz;

-- liga/desliga e número de dias, editáveis no painel (Configurações → Alertas e notificações)
insert into public.configuracoes (chave, valor, descricao)
values ('alertas_config', '{"parado_ativo": true, "parado_dias": 5}', 'Alertas: aviso de carro parado há muitos dias')
on conflict (chave) do nothing;
