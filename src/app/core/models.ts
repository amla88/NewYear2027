export type QuestionFieldType = 'short_text' | 'long_text' | 'choice' | 'number';
export type GameMode = 'individual' | 'team';
export type GameType = 'form' | 'photo';
export type GamePhase = 'open' | 'voting' | 'closed';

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

export interface GameSummary {
  game: Game;
  totalQuestions: number;
  answeredCount: number;
  totalSubmissions: number;
}
