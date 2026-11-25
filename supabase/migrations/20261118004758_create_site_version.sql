create table public.ajt3_site_version (
  id text primary key default 'site' check (id = 'site'),
  version text not null check (
    char_length(version) <= 32
    and version ~ '^(0|[1-9][0-9]*)[.](0|[1-9][0-9]*)[.](0|[1-9][0-9]*)$'
  ),
  release_notes text not null default '' check (char_length(release_notes) <= 2000)
);

insert into public.ajt3_site_version (version) values ('1.0.2');

alter table public.ajt3_site_version enable row level security;
revoke all on public.ajt3_site_version from public, anon, authenticated, service_role;
grant select on public.ajt3_site_version to anon, authenticated, service_role;
grant update (version, release_notes) on public.ajt3_site_version to service_role;

create policy "Published site version is readable" on public.ajt3_site_version
for select to anon, authenticated using (true);
