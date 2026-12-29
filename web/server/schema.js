// Every table of this app lives in the "sales" schema of the shared database.
export const NAME = 'sales';
export const TABLES = ['users', 'sessions', 'rate_limits', 'meta', 'shops'];
export const SCHEMA_VERSION = 1;
export const LOCK = 72700502;
export const SCHEMA = [
  `create table if not exists meta (id int primary key, version int not null)`,
  `create table if not exists users (
     id serial primary key, name text not null, name_key text not null unique,
     password_hash text not null, created_at timestamptz not null default now())`,
  `create table if not exists sessions (
     token_hash text primary key, user_id int not null references users(id) on delete cascade,
     expires_at timestamptz not null)`,
  `create table if not exists rate_limits (key text primary key, count int not null, reset_at timestamptz not null)`,
  `create table if not exists shops (
     user_id int primary key references users(id) on delete cascade, data jsonb not null,
     version int not null, updated_at timestamptz not null default now())`,
];
