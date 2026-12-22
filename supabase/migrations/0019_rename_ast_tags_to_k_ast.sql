-- Renames existing asset tags AST-#### to K-AST-#### to match the new prefix in Settings → Asset tags.
-- Data only, no schema change. Run once in the Supabase SQL editor. Safe to re-run: a second run finds
-- no AST- tags and changes nothing.
--
-- Before running: save the prefix K-AST- in Settings (checked below), and optionally preview with
--   SELECT asset_tag, 'K-' || asset_tag AS new_tag, serial_number FROM public.assets
--   WHERE asset_tag LIKE 'AST-%' ORDER BY asset_tag;
--
-- Renamed along with the tag:
--   * serial numbers that are the tag itself (items without a serial: 0017 defaults the serial to the tag)
--   * tag copies kept in check-out history (assignments), audit items and repair requests
-- Not renamed: free text that mentions a tag (alert titles, notes) and signed handover documents.
-- QR codes hold the asset's id, not its tag, so they are unaffected.
--
-- One transaction: if any check fails, nothing changes.

BEGIN;

DO $$
DECLARE
  prefix text;
  tag_clashes int;
  serial_clashes int;
BEGIN
  SELECT config->>'tagPrefix' INTO prefix FROM public.app_settings LIMIT 1;
  IF prefix IS DISTINCT FROM 'K-AST-' THEN
    RAISE EXCEPTION 'Save the asset tag prefix K-AST- in Settings first (currently: %)', coalesce(prefix, 'not set');
  END IF;

  SELECT count(*) INTO tag_clashes
  FROM public.assets a JOIN public.assets b ON b.asset_tag = 'K-' || a.asset_tag
  WHERE a.asset_tag LIKE 'AST-%';
  SELECT count(*) INTO serial_clashes
  FROM public.assets a JOIN public.assets b ON b.serial_number = 'K-' || a.serial_number
  WHERE a.asset_tag LIKE 'AST-%' AND a.serial_number = a.asset_tag;
  IF tag_clashes + serial_clashes > 0 THEN
    RAISE EXCEPTION 'Stopped: % tag(s) and % serial(s) would clash with existing K-AST- values', tag_clashes, serial_clashes;
  END IF;
END $$;

-- Keep each row's "last updated" time: a tag rename isn't an edit worth surfacing in "Recently updated".
ALTER TABLE public.assets DISABLE TRIGGER update_assets_updated_at;
ALTER TABLE public.assignments DISABLE TRIGGER update_assignments_updated_at;

-- In an UPDATE every expression sees the old row, so serial_number = asset_tag compares old values.
UPDATE public.assets
SET serial_number = CASE WHEN serial_number = asset_tag THEN 'K-' || serial_number ELSE serial_number END,
    asset_tag = 'K-' || asset_tag
WHERE asset_tag LIKE 'AST-%';

UPDATE public.assignments SET asset_tag = 'K-' || asset_tag WHERE asset_tag LIKE 'AST-%';

UPDATE public.audit_items
SET serial_number = CASE WHEN serial_number = asset_tag THEN 'K-' || serial_number ELSE serial_number END,
    asset_tag = 'K-' || asset_tag
WHERE asset_tag LIKE 'AST-%';

UPDATE public.repair_requests SET asset_tag = 'K-' || asset_tag WHERE asset_tag LIKE 'AST-%';

ALTER TABLE public.assets ENABLE TRIGGER update_assets_updated_at;
ALTER TABLE public.assignments ENABLE TRIGGER update_assignments_updated_at;

COMMIT;

-- Result: expect 0 AST- tags left.
SELECT
  count(*) FILTER (WHERE asset_tag LIKE 'K-AST-%') AS k_ast_tags,
  count(*) FILTER (WHERE asset_tag LIKE 'AST-%') AS ast_tags_left
FROM public.assets;
