import {
  Game,
  GameQuestion,
  InfoPage,
  MovieGuess,
  MoviePoster,
  PhotoEntry,
  PhotoVote,
  Player,
  Submission,
  Team,
} from './models';

export interface DemoStore {
  teams: Team[];
  players: Player[];
  games: Game[];
  questions: GameQuestion[];
  submissions: Submission[];
  photoEntries: PhotoEntry[];
  photoVotes: PhotoVote[];
  moviePosters: MoviePoster[];
  movieGuesses: MovieGuess[];
  infoPages: InfoPage[];
}

export function createInitialDemoStore(): DemoStore {
  return {
    teams: [
      { id: 't-1', name: 'Champagne', color: '#e8c670', sort_order: 1 },
      { id: 't-2', name: 'Paillettes', color: '#a78bfa', sort_order: 2 },
      { id: 't-3', name: 'Confettis', color: '#38bdf8', sort_order: 3 },
    ],
    players: [
      { id: 'p-1', name: 'Alice', team_id: 't-1', sort_order: 1 },
      { id: 'p-2', name: 'Lucas', team_id: 't-1', sort_order: 2 },
      { id: 'p-3', name: 'Chloé', team_id: 't-2', sort_order: 3 },
      { id: 'p-4', name: 'Thomas', team_id: 't-2', sort_order: 4 },
      { id: 'p-5', name: 'Manon', team_id: 't-3', sort_order: 5 },
      { id: 'p-6', name: 'Julien', team_id: null, sort_order: 6 },
    ],
    games: [
      {
        id: 'g-1',
        slug: 'quiz-2026',
        title: 'Quiz Rétro 2026',
        subtitle: 'En équipe · 3 questions rapides',
        emoji: '🧠',
        description:
          "Répondez aux petites questions souvenirs de l'année 2026.\nJeu en équipe : une seule réponse par équipe et les points comptent pour tous ses joueurs !",
        mode: 'team',
        game_type: 'form',
        phase: 'open',
        is_open: true,
        sort_order: 1,
      },
      {
        id: 'g-2',
        slug: 'blind-test',
        title: 'Mini Blind Test',
        subtitle: 'En équipe · Titre & artiste',
        emoji: '🎵',
        description:
          "Notez le titre et l'artiste pour chaque extrait diffusé.\nLes points sont attribués par l'organisateur et crédités à tous les joueurs de l'équipe.",
        mode: 'team',
        game_type: 'form',
        phase: 'closed',
        is_open: false,
        sort_order: 2,
      },
      {
        id: 'g-3',
        slug: 'prono-solo',
        title: 'Pronostic Minuit',
        subtitle: 'Individuel · 1 question',
        emoji: '🔮',
        description:
          "Chaque joueur fait son propre pronostic !\nVos points sont crédités à vous-même (et s'ajoutent au total de votre équipe si vous en avez une).",
        mode: 'individual',
        game_type: 'form',
        phase: 'open',
        is_open: true,
        sort_order: 3,
      },
      {
        id: 'g-4',
        slug: 'concours-photo',
        title: 'Concours Photo',
        subtitle: '1 photo par joueur · Vote après clôture',
        emoji: '📸',
        description:
          "Hollywood à la maison !\nGlissez-vous dans la peau des plus grandes stars du cinéma !\nReproduisez une affiche de film célèbre ou une scène mythique avec les invités et les accessoires disponibles sur place.\nFidélité à l'original, créativité et humour seront au rendez-vous !",
        mode: 'individual',
        game_type: 'photo',
        phase: 'open',
        is_open: true,
        sort_order: 4,
      },
      {
        id: 'g-5',
        slug: 'affiche-cinema',
        title: 'Affiche Cinéma',
        subtitle: 'Deviner le titre du film · Année 2026 ou 2027',
        emoji: '🎬',
        description:
          "Une affiche de film modifiée s'affiche avec l'année de sortie.\nProposez le titre du film.\nL'organisateur valide chaque proposition après cloture du jeu.",
        mode: 'individual',
        game_type: 'movie',
        phase: 'open',
        is_open: true,
        sort_order: 5,
      },
    ],
    questions: [
      {
        id: 'q-1',
        game_id: 'g-1',
        label: "Quel a été le moment le plus drôle de la soirée jusqu'ici ?",
        helper_text: 'Une phrase courte suffit',
        field_type: 'short_text',
        options: null,
        correct_answer: null,
        points: 2,
        required: true,
        sort_order: 1,
      },
      {
        id: 'q-2',
        game_id: 'g-1',
        label: "Combien de jours compte l'année 2027 ?",
        helper_text: null,
        field_type: 'choice',
        options: ['364 jours', '365 jours', '366 jours'],
        correct_answer: '365 jours',
        points: 1,
        required: true,
        sort_order: 2,
      },
      {
        id: 'q-3',
        game_id: 'g-1',
        label: 'Devinez combien de bouchons seront ouverts avant minuit',
        helper_text: 'Un nombre entier',
        field_type: 'number',
        options: null,
        correct_answer: null,
        points: 3,
        required: true,
        sort_order: 3,
      },
      {
        id: 'q-4',
        game_id: 'g-2',
        label: 'Extrait #1 — Titre & artiste',
        helper_text: "1 pt pour le titre, 1 pt pour l'artiste",
        field_type: 'short_text',
        options: null,
        correct_answer: null,
        points: 2,
        required: false,
        sort_order: 1,
      },
      {
        id: 'q-5',
        game_id: 'g-2',
        label: 'Extrait #2 — Titre & artiste',
        helper_text: "1 pt pour le titre, 1 pt pour l'artiste",
        field_type: 'short_text',
        options: null,
        correct_answer: null,
        points: 2,
        required: false,
        sort_order: 2,
      },
      {
        id: 'q-6',
        game_id: 'g-2',
        label: 'Extrait #3 — Titre & artiste',
        helper_text: "1 pt pour le titre, 1 pt pour l'artiste",
        field_type: 'short_text',
        options: null,
        correct_answer: null,
        points: 2,
        required: false,
        sort_order: 3,
      },
      {
        id: 'q-7',
        game_id: 'g-3',
        label: 'Qui criera « Bonne année » en premier à minuit ?',
        helper_text: 'Un prénom de la soirée',
        field_type: 'short_text',
        options: null,
        correct_answer: null,
        points: 3,
        required: true,
        sort_order: 1,
      },
    ],
    submissions: [],
    photoEntries: [],
    photoVotes: [],
    moviePosters: [],
    movieGuesses: [],
    infoPages: [
      {
        id: 'i-1',
        slug: 'programme',
        title: 'Programme de la soirée',
        emoji: '🥂',
        content:
          '19h30 — Accueil & apéritif de bienvenue\n20h30 — Ouverture du mini-jeu "Quiz Rétro 2026"\n21h30 — Repas festif\n22h45 — Mini Blind Test en équipe & correction en direct\n23h55 — Compte à rebours vers 2027\n00h00 — Bonne année & remise des prix !',
        sort_order: 1,
      },
      {
        id: 'i-2',
        slug: 'regles',
        title: 'Comment ça marche ?',
        emoji: '📱',
        content:
          "1. Sélectionnez votre prénom sur l'écran d'accueil.\n2. Si vous faites partie d'une équipe, les jeux d'équipe partagent automatiquement vos réponses et vos points avec tous les membres.\n3. Sur les jeux individuels, vous répondez pour vous-même (vos points s'ajoutent aussi à votre équipe).\n4. Vous pouvez modifier vos réponses tant que le jeu est ouvert.",
        sort_order: 2,
      },
    ],
  };
}
