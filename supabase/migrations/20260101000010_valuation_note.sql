-- The Manager-facing Record Valuation flow lets a Manager attach an
-- optional source/note to a valuation snapshot (e.g. "broker statement
-- 2026-09-08", "year-end gold appraisal"). Nullable, additive — existing
-- rows are unaffected.
alter table public.valuations add column note text;
