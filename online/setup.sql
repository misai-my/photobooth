-- Private storage for guest photos and leads. Only the "photobooth" function can read or write these.
create table public.booth_settings (id int primary key default 1 check (id = 1), key_hash text not null);
create table public.booth_photos (id uuid primary key, event text not null default '', host text not null default '', created_at timestamptz not null default now(), expires_at timestamptz not null default now() + interval '30 days');
create table public.booth_leads (id bigint generated always as identity primary key, photo_id uuid references public.booth_photos(id) on delete set null, event text not null default '', name text not null check (char_length(name) between 1 and 80), contact text not null check (char_length(contact) between 5 and 120), marketing boolean not null default false, created_at timestamptz not null default now());
create index booth_leads_photo on public.booth_leads(photo_id);
create index booth_photos_expiry on public.booth_photos(expires_at);
alter table public.booth_settings enable row level security;
alter table public.booth_photos enable row level security;
alter table public.booth_leads enable row level security;
revoke all on public.booth_settings, public.booth_photos, public.booth_leads from anon, authenticated;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('booth-photos', 'booth-photos', false, 5242880, array['image/jpeg']);
