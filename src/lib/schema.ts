export const SCHEMA_SQL = `
create table if not exists users (
  id text primary key,
  email text unique not null,
  password_hash text,
  name text not null default '',
  diet text not null check (diet in ('veg','jain','eggetarian','nonveg')),
  allergens text[] not null default '{}',
  city text not null,
  address text not null default '',
  lat double precision not null,
  lng double precision not null,
  budget integer not null default 500 check (budget > 0),
  is_eval boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists api_tokens (
  token_hash text primary key,
  user_id text not null references users(id) on delete cascade,
  label text not null default '',
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists api_tokens_user_idx on api_tokens(user_id);

create table if not exists restaurants (
  id text primary key,
  name text not null,
  city text not null,
  cuisine text not null,
  description text not null,
  lat double precision not null,
  lng double precision not null,
  rating real not null,
  open_hours text not null,
  is_open boolean not null,
  price_band integer not null
);
create index if not exists restaurants_city_idx on restaurants(city);

create table if not exists dishes (
  id text primary key,
  restaurant_id text not null references restaurants(id),
  name text not null,
  veg_type text not null check (veg_type in ('veg','egg','nonveg')),
  jain_friendly boolean not null,
  spice_level integer not null,
  allergens text[] not null default '{}',
  price integer not null,
  prep_minutes integer not null,
  rating real not null
);
create index if not exists dishes_restaurant_idx on dishes(restaurant_id);

create table if not exists cart_items (
  user_id text not null references users(id) on delete cascade,
  dish_id text not null references dishes(id),
  quantity integer not null check (quantity > 0),
  added_at timestamptz not null default now(),
  primary key (user_id, dish_id)
);

create table if not exists order_previews (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  cart_hash text not null,
  restaurant_id text not null,
  total integer not null,
  summary jsonb not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists order_previews_user_idx on order_previews(user_id);

create table if not exists orders (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  restaurant_id text not null references restaurants(id),
  confirmation_id text unique not null references order_previews(id),
  items jsonb not null,
  total integer not null,
  prep_minutes integer not null,
  travel_minutes integer not null,
  eta_minutes integer not null,
  address text not null,
  placed_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancel_reason text
);
create index if not exists orders_user_idx on orders(user_id, placed_at desc);

create table if not exists conversations (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  state jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

create table if not exists rate_events (
  user_id text not null references users(id) on delete cascade,
  kind text not null,
  at timestamptz not null default now()
);
create index if not exists rate_events_idx on rate_events(kind, at);
`;
