-- =============================================================================
-- OMSU-GUIDE · Migration 12 · AI assistant (SRS Part XV, items 1 and 2)
--   * a switch in the site settings; it starts off
--   * knowledge_chunks: what the assistant may know, in short pieces it can
--     look up by words and by meaning. The API fills it from what visitors can
--     already see, so it holds nothing private and can be rebuilt at any time.
--   * document_texts: the text of verified public documents, read once
--   * match_knowledge(): the look-up
-- =============================================================================

create extension if not exists vector with schema extensions;

alter table public.site_settings add column assistant_enabled boolean not null default false;
comment on column public.site_settings.assistant_enabled is
  'Whether the assistant may write answers with AI (Google Gemini). When off, it answers with search results only.';

-- -----------------------------------------------------------------------------
-- What the assistant may know
-- -----------------------------------------------------------------------------
create table public.knowledge_chunks (
  source_key text primary key,
  source_type text not null,
  title text not null,
  url text,
  content text not null,
  is_sample boolean not null default false,
  content_hash text not null,
  -- The meaning of the text as numbers, from the model named beside it. Null until it has been worked out.
  embedding extensions.vector(768),
  embedding_model text,
  words tsvector generated always as (
    setweight(to_tsvector('english'::regconfig, title), 'A') || setweight(to_tsvector('english'::regconfig, content), 'B')
  ) stored,
  updated_at timestamptz not null default now()
);
create index knowledge_chunks_words_idx on public.knowledge_chunks using gin (words);
comment on table public.knowledge_chunks is
  'Published information in short pieces, for the assistant. Rebuilt by the API; not edited by anyone.';

create trigger set_updated_at before update on public.knowledge_chunks
  for each row execute function public.set_updated_at();

create table public.document_texts (
  document_id uuid primary key references public.academic_documents (id) on delete cascade,
  content text not null default '',
  -- text: taken from the PDF. ai: read from a picture by AI. none: nothing could be read.
  method text not null,
  read_at timestamptz not null default now(),
  constraint document_texts_method_check check (method in ('text', 'ai', 'none'))
);
comment on table public.document_texts is
  'The text of verified public documents, so the assistant can look things up in them.';

-- Only the API (service role) uses these tables, so there are no policies.
alter table public.knowledge_chunks enable row level security;
alter table public.document_texts enable row level security;
revoke all on table public.knowledge_chunks, public.document_texts from anon, authenticated;
grant select, insert, update, delete on table public.knowledge_chunks, public.document_texts to service_role;

-- -----------------------------------------------------------------------------
-- The look-up: pieces that share words with the question, and pieces that mean
-- something close to it, joined by how high each stands in either list
-- (reciprocal rank fusion). Comparing every piece is fast for one campus.
-- -----------------------------------------------------------------------------
create or replace function public.match_knowledge(
  p_words text,
  p_embedding extensions.vector(768) default null,
  p_limit integer default 10
)
returns table (source_key text, score double precision)
language sql
stable
security invoker
set search_path = ''
as $$
  with question as (
    select websearch_to_tsquery('english'::regconfig, coalesce(p_words, '')) as words
  ),
  by_words as (
    select k.source_key,
           row_number() over (order by ts_rank(k.words, question.words, 1) desc, k.source_key) as place
      from public.knowledge_chunks k
     cross join question
     where k.words @@ question.words
     order by place
     limit 30
  ),
  by_meaning as (
    select k.source_key,
           row_number() over (order by k.embedding operator(extensions.<=>) p_embedding, k.source_key) as place
      from public.knowledge_chunks k
     where p_embedding is not null
       and k.embedding is not null
     order by place
     limit 30
  )
  select found.source_key, sum(1.0 / (60 + found.place))::double precision as score
    from (select * from by_words union all select * from by_meaning) as found
   group by found.source_key
   order by score desc, found.source_key
   limit least(greatest(coalesce(p_limit, 10), 1), 50);
$$;

revoke all on function public.match_knowledge(text, extensions.vector, integer) from public, anon, authenticated;
grant execute on function public.match_knowledge(text, extensions.vector, integer) to service_role;
