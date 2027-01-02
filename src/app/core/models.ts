export type QuestionFieldType = 'short_text' | 'long_text' | 'choice' | 'number';
export type GameMode = 'individual' | 'team';
export type GameType = 'form' | 'photo' | 'movie' | 'action';
export type GamePhase = 'open' | 'voting' | 'closed' | 'termine';

export interface Team {
  id: string;
  name: string;
  color: string | null;
  sort_order: number;
}

export interface Player {
  id: string;
  name: string;
  team_id: string | null;
  sort_order: number;
}

export interface Game {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  emoji: string;
  description: string;
  mode: GameMode;
  game_type: GameType;
  phase: GamePhase;
  is_open: boolean;
  sort_order: number;
}

export interface GameQuestion {
  id: string;
  game_id: string;
  label: string;
  helper_text: string | null;
  field_type: QuestionFieldType;
  options: string[] | null;
  correct_answer: string | null;
  points: number;
  required: boolean;
  sort_order: number;
}

export interface Submission {
  id: string;
  game_id: string;
  question_id: string;
  player_id: string;
  team_id: string | null;
  participant_key: string;
  answer: string;
  score: number | null;
  updated_at: string;
}

export interface PhotoEntry {
  id: string;
  game_id: string;
  player_id: string;
  image_url: string;
  caption: string;
  score: number | null;
  updated_at: string;
}

export interface PhotoVote {
  id: string;
  game_id: string;
  entry_id: string;
  voter_player_id: string;
  created_at: string;
}

export interface PhotoEntrySummary {
  entry: PhotoEntry;
  player: Player | null;
  team: Team | null;
  votesCount: number;
  isVotedByCurrentPlayer: boolean;
  isOwnEntry: boolean;
}

export interface InfoPage {
  id: string;
  slug: string;
  title: string;
  emoji: string;
  content: string;
  sort_order: number;
}

export interface PlayerLeaderboardRow {
  player: Player;
  team: Team | null;
  totalScore: number;
  teamSharedScore: number;
  individualScore: number;
  answeredCount: number;
}

export interface TeamLeaderboardRow {
  team: Team;
  memberCount: number;
  totalScore: number;
  answeredCount: number;
}

export interface LeaderboardGameBreakdown {
  gameId: string;
  gameTitle: string;
  emoji: string;
  points: number;
  scope: 'individual' | 'team';
}

export interface PlayerLeaderboardDetail extends PlayerLeaderboardRow {
  breakdown: LeaderboardGameBreakdown[];
}

export interface TeamLeaderboardDetail extends TeamLeaderboardRow {
  breakdown: LeaderboardGameBreakdown[];
}

export interface GameSummary {
  game: Game;
  totalQuestions: number;
  answeredCount: number;
  totalSubmissions: number;
}

export interface MoviePoster {
  id: string;
  game_id: string;
  image_url: string;
  year: 2026 | 2027;
  official_title: string;
  points: number;
  sort_order: number;
  created_at: string;
}

export interface MovieGuess {
  id: string;
  poster_id: string;
  player_id: string;
  team_id: string | null;
  participant_key: string;
  proposal: string;
  is_correct: boolean | null;
  points: number | null;
  updated_at: string;
}

export interface MoviePosterWithGuess extends MoviePoster {
  guess: MovieGuess | null;
  hasGuessed: boolean;
}

export interface MovieGuessReview {
  poster: MoviePoster;
  guesses: MovieGuessWithPlayer[];
}

export interface MovieGuessWithPlayer extends MovieGuess {
  player: Player | null;
  team: Team | null;
}

export interface PlayerAction {
  id: string;
  game_id: string;
  player_id: string;
  action_text: string;
  points: number;
  is_validated: boolean | null;
  updated_at: string;
}
