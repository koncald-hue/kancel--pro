-- Koupě předplatného bez zkušební doby: uživatel si smí založit záznam ve stavu 'requested' (bez přístupu, čeká na platbu).
-- Přístup dál vzniká jen zkušební dobou (nejvýš 14 dní) nebo zaplacením (apply_lawyer_payment).
begin;
drop policy if exists "lawyer_access_insert" on public.lawyer_access;
create policy "lawyer_access_insert" on public.lawyer_access for insert with check (
  auth.uid() = user_id
  and ((status = 'trial' and until <= current_date + 14) or (status = 'requested' and until is null))
);
commit;
