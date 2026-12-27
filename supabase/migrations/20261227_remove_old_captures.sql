-- Run this only AFTER the version that uses public.captures is live: the old version still needs
-- the old table for photos sent from a phone to a computer.
-- Permanently deletes the customer photos still in it and closes it for everyone but the server.
begin;
delete from public.room_captures;
revoke all on public.room_captures from public, anon, authenticated;
commit;
