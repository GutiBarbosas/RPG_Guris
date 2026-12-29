-- Imita, num PostgreSQL comum, o mínimo que o Supabase já traz pronto. SOMENTE PARA TESTES.
create role anon nologin;
create role authenticated nologin;
create role authenticator login password 'teste' noinherit;
grant anon, authenticated to authenticator;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique,
  senha text, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true)::jsonb->>'sub', '')::uuid $$;
grant usage on schema auth to anon, authenticated;
grant usage on schema public to anon, authenticated;
-- privilégios padrão amplos, como no Supabase (o schema.sql precisa revogá-los)
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
create publication supabase_realtime;
