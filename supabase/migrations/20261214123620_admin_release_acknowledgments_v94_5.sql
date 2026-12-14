create table public.admin_release_acknowledgments (
  user_id uuid not null
    references public.admin_users(user_id)
    on update cascade on delete cascade,
  release_id text not null
    check (length(release_id) between 1 and 100),
  acknowledged_at timestamptz not null default now(),
  primary key (user_id, release_id)
);

alter table public.admin_release_acknowledgments
  enable row level security;

revoke all on public.admin_release_acknowledgments
  from public, anon, authenticated;

grant select on public.admin_release_acknowledgments
  to authenticated;

grant insert (user_id, release_id)
  on public.admin_release_acknowledgments
  to authenticated;

create policy admin_release_ack_read_own
on public.admin_release_acknowledgments
for select to authenticated
using (
  user_id = (select auth.uid())
  and exists (
    select 1
    from public.admin_users a
    where a.user_id = (select auth.uid())
      and a.is_active
  )
);

create policy admin_release_ack_insert_own
on public.admin_release_acknowledgments
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1
    from public.admin_users a
    where a.user_id = (select auth.uid())
      and a.is_active
  )
);

notify pgrst, 'reload schema';
