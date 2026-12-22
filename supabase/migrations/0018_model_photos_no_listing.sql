-- Security Advisor "Public Bucket Allows Listing" (model-photos). Requires 0017. Safe to re-run.
--
-- The bucket is public, so photos load by public URL without any SELECT policy. The broad SELECT
-- policy from 0017 only added the ability for any signed-in user to list every file in the bucket.
-- Storage's remove() still needs SELECT on the rows it deletes, so SELECT is kept for the same
-- people who may delete (assets.edit) instead of being dropped.

DROP POLICY IF EXISTS "Signed-in users list model photos" ON storage.objects;
DROP POLICY IF EXISTS "Asset editors read model photo objects" ON storage.objects;
CREATE POLICY "Asset editors read model photo objects" ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'model-photos' AND (SELECT private.has_perm('assets.edit')));
