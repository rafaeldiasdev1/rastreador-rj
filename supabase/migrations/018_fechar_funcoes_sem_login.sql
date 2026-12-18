-- 018_fechar_funcoes_sem_login.sql
-- Fecha as 4 funções que o Supabase aponta como chamáveis por quem não fez login (anon).
-- Nenhuma delas é chamada sem login pelo app: o painel do instalador só chama is_instalador()
-- depois do signInWithPassword, e a Edge Function "api" usa a chave de serviço.
-- O admin, os instaladores e as Edge Functions continuam funcionando como hoje.

-- 1) Funções de checagem do instalador: ficam só para quem está logado.
--    Hoje, para quem não fez login, elas já respondem sempre "false" (auth.uid() é nulo),
--    então nada vazava; isto só tira a porta aberta.
revoke execute on function public.is_instalador() from public, anon;
revoke execute on function public.os_e_do_instalador(text) from public, anon;
revoke execute on function public.os_editavel_pelo_instalador(uuid) from public, anon;
grant execute on function
  public.is_instalador(),
  public.os_e_do_instalador(text),
  public.os_editavel_pelo_instalador(uuid)
to authenticated;

-- 2) abrir_os_do_veiculo() é a função do gatilho "abrir_os" na tabela veiculos.
--    O gatilho continua disparando (o Postgres só checa essa permissão ao criar o gatilho);
--    ninguém precisa chamá-la pela API, nem logado.
revoke execute on function public.abrir_os_do_veiculo() from public, anon, authenticated;

-- 3) (Opcional) Evita que funções novas nasçam abertas a quem não fez login.
--    Depois disso, cada função nova que precisar ser pública terá de receber "grant ... to anon" explícito.
-- alter default privileges for role postgres in schema public
--   revoke execute on functions from public, anon;
