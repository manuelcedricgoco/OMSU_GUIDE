-- =============================================================================
-- OMSU-GUIDE · Migration 6 · Document storage (SRS 11.4)
--   * private bucket: no storage policies, so only the API's service role can
--     read or write objects
--   * visitors download verified public documents through short-lived signed
--     URLs issued by the API
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'academic-documents',
  'academic-documents',
  false,
  10485760,
  array['application/pdf', 'image/png', 'image/jpeg']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
