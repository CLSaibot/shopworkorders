-- Priority levels P0–P3 (0 = emergency, done by end of day; 3 = lowest).
alter table public.work_orders drop constraint if exists work_orders_priority_check;
update public.work_orders set priority = case priority
  when 'urgent' then '0' when 'high' then '1' when 'normal' then '2' when 'low' then '3' else priority end;
alter table public.work_orders alter column priority set default '2';
alter table public.work_orders add constraint work_orders_priority_check check (priority in ('0','1','2','3'));
create index if not exists work_orders_priority_idx on public.work_orders (priority);

-- Anyone signed in (techs, shop, managers) can change a ticket's priority; every change is logged.
create or replace function public.set_work_order_priority(p_wo bigint, p_priority text)
returns void language plpgsql security definer set search_path = public as $$
declare old text;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if p_priority not in ('0','1','2','3') then raise exception 'Priority must be P0, P1, P2 or P3'; end if;
  select priority into old from work_orders where id = p_wo for update;
  if not found then raise exception 'Work order not found'; end if;
  if old = p_priority then return; end if;
  update work_orders set priority = p_priority where id = p_wo;
  perform log_event(p_wo, 'priority', format('Priority changed from P%s to P%s', old, p_priority));
end $$;
revoke execute on function public.set_work_order_priority(bigint, text) from public, anon;
grant execute on function public.set_work_order_priority(bigint, text) to authenticated;
