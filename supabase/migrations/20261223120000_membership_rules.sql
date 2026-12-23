-- Membership: what a family member may change by calling the database directly.
--
-- Run this against a database that already has schema.sql as it was before
-- 2026-12-23. schema.sql itself has been updated to include this, so a fresh
-- project needs only that file and not this one.
--
-- The app never did any of this, but anybody signed in could, with their own
-- token: set their family's join code to one letter, or remove, add or rename
-- the other members. Now a join code changes only through rotate_join_code(),
-- people join only through create_family() and join_family(), and a member may
-- change nobody's name and colour but their own.
--
-- And Supabase grants every new function to anon and authenticated by name, so
-- revoking from PUBLIC alone left generate_join_code() and pick_member_color()
-- callable by anybody. They are for the functions here only.
--
-- No rows change, and the app needs no deploy: apply it at any time.

begin;

-- Who may write to families and members, and call the helpers.
revoke insert, update, delete on families from anon, authenticated;
grant  update (name)          on families to authenticated;

drop policy members_all on members;
create policy members_read on members
  for select to authenticated using (family_id = current_family_id());
create policy members_write_self on members
  for update to authenticated using (id = auth.uid())
  with check (id = auth.uid() and family_id = current_family_id());
revoke insert, update, delete on members from anon, authenticated;
grant  update (name, color)   on members to authenticated;

revoke all on function generate_join_code()      from public, anon, authenticated;
revoke all on function pick_member_color(uuid)   from public, anon, authenticated;
revoke all on function create_family(text, text) from public, anon;
revoke all on function join_family(text, text)   from public, anon;
revoke all on function rotate_join_code()        from public, anon;
revoke all on function current_family_id()       from public, anon;

commit;
