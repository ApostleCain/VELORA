INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'velora-books',
  'velora-books',
  false,
  62914560,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'application/epub+zip', 'application/epub']
)
ON CONFLICT (id) DO UPDATE
SET public = false, file_size_limit = 62914560,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DO $$
BEGIN
  CREATE POLICY "Authors upload their own book files"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'velora-books'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  CREATE POLICY "Authors view their own book files"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'velora-books'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  CREATE POLICY "Authors delete their own book files"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'velora-books'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;
