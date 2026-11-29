\set ON_ERROR_STOP on
create role anon nologin;
create role authenticated nologin;
create schema auth;
grant usage on schema auth to authenticated;
create table auth.users (id uuid primary key);
create or replace function auth.uid()
returns uuid language sql stable
as 'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
grant execute on function auth.uid() to authenticated;
