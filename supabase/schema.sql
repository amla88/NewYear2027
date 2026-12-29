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
  game_type text not null default 'form' check (game_type in ('form', 'photo', 'movie')),
  phase text not null default 'open' check (phase in ('open', 'voting', 'closed')),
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
  updated_at timestamptz not null default now(),
  unique (game_id, player_id)
);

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

-- ============================================================
-- Données de démonstration (à modifier selon vos invités & jeux)
-- ============================================================
insert into public.teams (name, color, sort_order) values
  ('Champagne', '#e8c670', 1),
  ('Paillettes', '#a78bfa', 2),
  ('Confettis', '#38bdf8', 3)
on conflict (name) do nothing;

insert into public.players (name, team_id, sort_order)
select v.name, t.id, v.sort_order
from (values
  ('Alice', 'Champagne', 1),
  ('Lucas', 'Champagne', 2),
  ('Chloé', 'Paillettes', 3),
  ('Thomas', 'Paillettes', 4),
  ('Manon', 'Confettis', 5),
  ('Julien', null, 6)
) as v(name, team_name, sort_order)
left join public.teams t on t.name = v.team_name
on conflict (name) do nothing;

insert into public.info_pages (slug, title, emoji, content, sort_order) values
  (
    'programme',
    'Programme de la soirée',
    '🥂',
    E'19h30 — Accueil & apéritif de bienvenue\n20h30 — Ouverture du mini-jeu "Quiz Rétro 2026"\n21h30 — Repas festif\n22h45 — Mini Blind Test en équipe & correction en direct\n23h55 — Compte à rebours vers 2027\n00h00 — Bonne année & remise des prix !',
    1
  ),
  (
    'regles',
    'Comment ça marche ?',
    '📱',
    E'1. Sélectionnez votre prénom sur l''écran d''accueil.\n2. Si vous faites partie d''une équipe, les jeux d''équipe partagent automatiquement vos réponses et vos points avec tous les membres.\n3. Sur les jeux individuels, vous répondez pour vous-même (vos points s''ajoutent aussi à votre équipe).\n4. Vous pouvez modifier vos réponses tant que le jeu est ouvert.',
    2
  )
on conflict (slug) do nothing;

-- Jeu 1 : Quiz 2026 (en équipe : points partagés entre tous les membres)
insert into public.games (slug, title, subtitle, emoji, description, mode, is_open, sort_order)
values (
  'quiz-2026',
  'Quiz Rétro 2026',
  'En équipe · 3 questions rapides',
  '🧠',
  E'Répondez aux petites questions souvenirs de l''année 2026.\nJeu en équipe : une seule réponse par équipe et les points comptent pour tous ses joueurs !',
  'team',
  true,
  1
)
on conflict (slug) do nothing;

insert into public.game_questions (game_id, label, helper_text, field_type, options, correct_answer, points, required, sort_order)
select g.id, q.label, q.helper_text, q.field_type, q.options::jsonb, q.correct_answer, q.points, q.required, q.sort_order
from public.games g
cross join (values
  ('Quel a été le moment le plus drôle de la soirée jusqu''ici ?', 'Une phrase courte suffit', 'short_text', null, null, 2, true, 1),
  ('Combien de jours compte l''année 2027 ?', null, 'choice', '["364 jours", "365 jours", "366 jours"]', '365 jours', 1, true, 2),
  ('Devinez combien de bouchons seront ouverts avant minuit', 'Un nombre entier', 'number', null, null, 3, true, 3)
) as q(label, helper_text, field_type, options, correct_answer, points, required, sort_order)
where g.slug = 'quiz-2026'
  and not exists (select 1 from public.game_questions existing where existing.game_id = g.id);

-- Jeu 2 : Blind Test (en équipe, fermé au départ)
insert into public.games (slug, title, subtitle, emoji, description, mode, is_open, sort_order)
values (
  'blind-test',
  'Mini Blind Test',
  'En équipe · Titre & artiste',
  '🎵',
  E'Notez le titre et l''artiste pour chaque extrait diffusé.\nLes points sont attribués par l''organisateur et crédités à tous les joueurs de l''équipe.',
  'team',
  false,
  2
)
on conflict (slug) do nothing;

insert into public.game_questions (game_id, label, helper_text, field_type, options, correct_answer, points, required, sort_order)
select g.id, q.label, q.helper_text, q.field_type, q.options::jsonb, q.correct_answer, q.points, q.required, q.sort_order
from public.games g
cross join (values
  ('Extrait #1 — Titre & artiste', '1 pt pour le titre, 1 pt pour l''artiste', 'short_text', null, null, 2, false, 1),
  ('Extrait #2 — Titre & artiste', '1 pt pour le titre, 1 pt pour l''artiste', 'short_text', null, null, 2, false, 2),
  ('Extrait #3 — Titre & artiste', '1 pt pour le titre, 1 pt pour l''artiste', 'short_text', null, null, 2, false, 3)
) as q(label, helper_text, field_type, options, correct_answer, points, required, sort_order)
where g.slug = 'blind-test'
  and not exists (select 1 from public.game_questions existing where existing.game_id = g.id);

-- Jeu 3 : Pronostic solo (exemple de jeu individuel)
insert into public.games (slug, title, subtitle, emoji, description, mode, is_open, sort_order)
values (
  'prono-solo',
  'Pronostic Minuit',
  'Individuel · 1 question',
  '🔮',
  E'Chaque joueur fait son propre pronostic !\nVos points sont crédités à vous-même (et s''ajoutent au total de votre équipe si vous en avez une).',
  'individual',
  true,
  3
)
on conflict (slug) do nothing;

insert into public.game_questions (game_id, label, helper_text, field_type, options, correct_answer, points, required, sort_order)
select g.id, q.label, q.helper_text, q.field_type, q.options::jsonb, q.correct_answer, q.points, q.required, q.sort_order
from public.games g
cross join (values
  ('Qui criera « Bonne année » en premier à minuit ?', 'Un prénom de la soirée', 'short_text', null, null, 3, true, 1)
) as q(label, helper_text, field_type, options, correct_answer, points, required, sort_order)
where g.slug = 'prono-solo'
  and not exists (select 1 from public.game_questions existing where existing.game_id = g.id);

-- Migration douce si la table games existait avant le concours photo
alter table public.games add column if not exists game_type text not null default 'form';
alter table public.games add column if not exists phase text not null default 'open';
alter table public.games drop constraint if exists games_game_type_check;
alter table public.games add constraint games_game_type_check check (game_type in ('form', 'photo', 'movie'));

-- Jeu 4 : Concours photo (1 photo par joueur, vote après clôture des dépôts)
insert into public.games (slug, title, subtitle, emoji, description, mode, game_type, phase, is_open, sort_order)
values (
  'concours-photo',
  'Concours Photo',
  '1 photo par joueur · Vote après clôture',
  '📸',
  $$Prenez ou importez votre plus belle photo de la soirée !
Vous pouvez la remplacer tant que les dépôts sont ouverts.
Dès que le concours est clôturé, le vote s'ouvre (impossible de voter pour sa propre photo).$$,
  'individual',
  'photo',
  'open',
  true,
  4
)
on conflict (slug) do nothing;

-- Jeu 5 : Affiche Cinéma (deviner le titre d'un film à partir d'une affiche modifiée)
insert into public.games (slug, title, subtitle, emoji, description, mode, game_type, phase, is_open, sort_order)
values (
  'affiche-cinema',
  'Affiche Cinéma',
  'Deviner le titre du film · Année 2026 ou 2027',
  '🎬',
  $$Une affiche de film modifiée s'affiche avec l'année de sortie.
Proposez le titre du film.
L'organisateur valide chaque proposition après cloture du jeu.$$,
  'individual',
  'movie',
  'open',
  true,
  5
)
on conflict (slug) do nothing;

-- Exemple d'affiches (à remplacer par de vraies affiches uploadées par l'admin)
insert into public.movie_posters (game_id, image_url, year, official_title, points, sort_order)
select g.id, v.image_url, v.year, v.official_title, v.points, v.sort_order
from public.games g
cross join (values
  ('/assets/movies/poster1.jpg', 2026, $$Toy Story 5$$, 1, 1),
  ('/assets/movies/poster2.jpg', 2026, $$Le diable s'habille en Prada 2$$, 1, 2),
  ('/assets/movies/poster3.jpg', 2026, $$Dune : Troisième partie$$, 1, 3),
  ('/assets/movies/poster4.jpg', 2026, $$Super Mario Galaxy$$, 1, 4),
  ('/assets/movies/poster5.jpg', 2026, $$Avengers: Doomsday$$, 1, 5),
  ('/assets/movies/poster6.jpg', 2026, $$Michael$$, 1, 6),  
  ('/assets/movies/poster7.jpg', 2026, $$The Mandalorian and Grogu$$, 1, 7),
  ('/assets/movies/poster8.jpg', 2027, $$Shrek 5$$, 1, 8),
  ('/assets/movies/poster9.jpg', 2027, $$The Legend of Zelda$$, 1, 9),
  ('/assets/movies/poster10.jpg', 2027, $$Scream 7$$, 1, 10)
) as v(image_url, year, official_title, points, sort_order)
where g.slug = 'affiche-cinema'
  and not exists (select 1 from public.movie_posters existing where existing.game_id = g.id);
