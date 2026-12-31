-- ============================================================
-- Schéma Supabase pour l'application "Réveillon 2027"
-- À coller et exécuter dans : Supabase > SQL Editor > New query
-- Modèle : Joueurs séparés + Équipes (optionnelles)
--   - Un joueur peut jouer en solo OU faire partie d'une équipe.
--   - Sur un jeu en mode 'team' (équipe), les réponses et les
--     points sont partagés entre tous les joueurs de l'équipe.
-- ============================================================

-- 1. Extension UUID
create extension if not exists "pgcrypto";

-- 2. Équipes
create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  color text,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

-- 3. Joueurs (chacun peut appartenir à 0 ou 1 équipe)
create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  team_id uuid references public.teams(id) on delete set null,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

-- Migration douce si la table players existait déjà dans l'ancienne version
alter table public.players add column if not exists team_id uuid references public.teams(id) on delete set null;

-- 4. Mini-jeux (mode 'team' = réponse & points partagés par équipe, 'individual' = par joueur)
create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  subtitle text,
  emoji text not null default '🎉',
  description text not null default '',
  mode text not null default 'individual' check (mode in ('individual', 'team')),
  game_type text not null default 'form' check (game_type in ('form', 'photo', 'movie', 'action')),
  phase text not null default 'open' check (phase in ('open', 'voting', 'closed', 'termine')),
  is_open boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

-- Migration douce si la table games existait déjà
alter table public.games add column if not exists mode text not null default 'individual' check (mode in ('individual', 'team'));

-- 5. Questions / champs courts par mini-jeu
create table if not exists public.game_questions (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  label text not null,
  helper_text text,
  field_type text not null default 'short_text'
    check (field_type in ('short_text', 'long_text', 'choice', 'number')),
  options jsonb,
  correct_answer text,
  points int not null default 1,
  required boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

-- 6. Réponses soumises
-- participant_key vaut :
--   - 'team:<team_id>'   pour un jeu en mode 'team' (si le joueur a une équipe)
--   - 'player:<player_id>' pour un jeu 'individual' ou un joueur solo
create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  question_id uuid not null references public.game_questions(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  team_id uuid references public.teams(id) on delete set null,
  participant_key text not null,
  answer text not null default '',
  score int,
  updated_at timestamptz not null default now(),
  unique (question_id, participant_key)
);

-- Index utiles pour l'admin et le chargement mobile
create index if not exists idx_players_team on public.players(team_id);
create index if not exists idx_questions_game on public.game_questions(game_id, sort_order);
create index if not exists idx_submissions_game on public.submissions(game_id);
create index if not exists idx_submissions_player on public.submissions(player_id);
create index if not exists idx_submissions_team on public.submissions(team_id);

-- 7. Pages d'explications / programme / règles
create table if not exists public.info_pages (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  emoji text not null default 'ℹ️',
  content text not null default '',
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

-- Trigger updated_at automatique sur submissions
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_submissions_updated_at on public.submissions;
create trigger trg_submissions_updated_at
  before update on public.submissions
  for each row execute function public.set_updated_at();

-- 8. Affiches cinéma (jeu : deviner le titre d'un film à partir d'une affiche modifiée)
--    Chaque affiche a une année (2026 ou 2027) et un titre officiel.
--    Les joueurs proposent un titre. L'organisateur valide après cloture.
create table if not exists public.movie_posters (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  image_url text not null,
  year int not null check (year in (2026, 2027)),
  official_title text not null,
  points int not null default 1,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

-- 9. Devinettes des joueurs (une proposition par joueur et par affiche)
create table if not exists public.movie_guesses (
  id uuid primary key default gen_random_uuid(),
  poster_id uuid not null references public.movie_posters(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  team_id uuid references public.teams(id) on delete set null,
  participant_key text not null,
  proposal text not null default '',
  is_correct boolean,
  points int,
  updated_at timestamptz not null default now(),
  unique (poster_id, participant_key)
);

-- Index utiles
create index if not exists idx_movie_posters_game on public.movie_posters(game_id, sort_order);
create index if not exists idx_movie_guesses_poster on public.movie_guesses(poster_id);
create index if not exists idx_movie_guesses_player on public.movie_guesses(player_id);

-- Trigger updated_at automatique sur movie_guesses
drop trigger if exists trg_movie_guesses_updated_at on public.movie_guesses;
create trigger trg_movie_guesses_updated_at
  before update on public.movie_guesses
  for each row execute function public.set_updated_at();

-- 8. Concours photo (1 photo max par joueur et par jeu, stockée sur Ionos)
create table if not exists public.photo_entries (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  image_url text not null,
  caption text not null default '',
  score int not null default 0,
  updated_at timestamptz not null default now(),
  unique (game_id, player_id)
);

-- Migration douce si la table photo_entries existait déjà sans score
alter table public.photo_entries add column if not exists score int not null default 0;

create table if not exists public.photo_votes (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  entry_id uuid not null references public.photo_entries(id) on delete cascade,
  voter_player_id uuid not null references public.players(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (game_id, voter_player_id)
);

create index if not exists idx_photo_entries_game on public.photo_entries(game_id);
create index if not exists idx_photo_votes_game on public.photo_votes(game_id);
create index if not exists idx_photo_votes_entry on public.photo_votes(entry_id);

create table if not exists public.player_actions (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  action_text text not null,
  points int not null default 5,
  is_validated boolean null,
  updated_at timestamptz not null default now(),
  unique (game_id, player_id)
);

create index if not exists idx_player_actions_game on public.player_actions(game_id);
create index if not exists idx_player_actions_player on public.player_actions(player_id);

drop trigger if exists trg_photo_entries_updated_at on public.photo_entries;
create trigger trg_photo_entries_updated_at
  before update on public.photo_entries
  for each row execute function public.set_updated_at();

create or replace function public.prevent_self_photo_vote()
returns trigger as $$
declare
  entry_owner uuid;
  entry_game uuid;
begin
  select player_id, game_id into entry_owner, entry_game
  from public.photo_entries
  where id = new.entry_id;

  if entry_owner is null then
    raise exception 'Photo introuvable.';
  end if;

  if entry_game <> new.game_id then
    raise exception 'Cette photo n''appartient pas à ce concours.';
  end if;

  if entry_owner = new.voter_player_id then
    raise exception 'Impossible de voter pour votre propre photo.';
  end if;

  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_prevent_self_photo_vote on public.photo_votes;
create trigger trg_prevent_self_photo_vote
  before insert or update on public.photo_votes
  for each row execute function public.prevent_self_photo_vote();

-- ============================================================
-- Sécurité simplifiée (application privée à usage unique)
-- ============================================================
alter table public.teams enable row level security;
alter table public.players enable row level security;
alter table public.games enable row level security;
alter table public.game_questions enable row level security;
alter table public.submissions enable row level security;
alter table public.info_pages enable row level security;
alter table public.photo_entries enable row level security;
alter table public.photo_votes enable row level security;

drop policy if exists "anon_all_photo_entries" on public.photo_entries;
create policy "anon_all_photo_entries" on public.photo_entries for all to anon using (true) with check (true);

drop policy if exists "anon_all_photo_votes" on public.photo_votes;
create policy "anon_all_photo_votes" on public.photo_votes for all to anon using (true) with check (true);

drop policy if exists "anon_all_movie_posters" on public.movie_posters;
create policy "anon_all_movie_posters" on public.movie_posters for all to anon using (true) with check (true);

drop policy if exists "anon_all_movie_guesses" on public.movie_guesses;
create policy "anon_all_movie_guesses" on public.movie_guesses for all to anon using (true) with check (true);

drop policy if exists "anon_all_teams" on public.teams;
create policy "anon_all_teams" on public.teams for all to anon using (true) with check (true);

drop policy if exists "anon_all_players" on public.players;
create policy "anon_all_players" on public.players for all to anon using (true) with check (true);

drop policy if exists "anon_all_games" on public.games;
create policy "anon_all_games" on public.games for all to anon using (true) with check (true);

drop policy if exists "anon_all_questions" on public.game_questions;
create policy "anon_all_questions" on public.game_questions for all to anon using (true) with check (true);

drop policy if exists "anon_all_submissions" on public.submissions;
create policy "anon_all_submissions" on public.submissions for all to anon using (true) with check (true);

drop policy if exists "anon_all_info_pages" on public.info_pages;
create policy "anon_all_info_pages" on public.info_pages for all to anon using (true) with check (true);

alter table public.player_actions enable row level security;

drop policy if exists "anon_all_player_actions" on public.player_actions;
create policy "anon_all_player_actions" on public.player_actions for all to anon using (true) with check (true);
