-- Guarda o código da última mensagem do WhatsApp processada (a Meta reenvia mensagens quando a resposta demora)
alter table public.emergencia_conversas add column if not exists ultima_msg text;
