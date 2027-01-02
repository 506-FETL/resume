-- 一次性 PostgreSQL 用 pgcrypto 模拟 Vault 接口。真实 Vault 由迁移演练验证。
create extension if not exists pgcrypto with schema extensions;
select set_config('p0.vault_key',gen_random_uuid()::text,true);
create schema vault;
create table vault.secrets (id uuid primary key default gen_random_uuid(), secret text not null);
create view vault.decrypted_secrets as
  select id,extensions.pgp_sym_decrypt(decode(secret,'base64'),current_setting('p0.vault_key')) as decrypted_secret
  from vault.secrets;
create function vault.create_secret(text) returns uuid language sql as $$
  insert into vault.secrets(secret)
  values (encode(extensions.pgp_sym_encrypt($1,current_setting('p0.vault_key')),'base64')) returning id
$$;
create function vault.update_secret(uuid,text) returns void language sql as $$
  update vault.secrets set secret = encode(extensions.pgp_sym_encrypt($2,current_setting('p0.vault_key')),'base64')
  where id = $1
$$;
