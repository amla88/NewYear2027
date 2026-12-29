export interface AppEnvironment {
  production: boolean;
  appName: string;
  /** Date cible du compte à rebours (ISO avec fuseau horaire) */
  partyTargetDate: string;
  /** Code PIN léger pour éviter que les invités n'ouvrent l'admin par erreur */
  adminPin: string;
  /** URL du projet Supabase (ex: https://xyzcompany.supabase.co) */
  supabaseUrl: string;
  /** Clé publique "anon" Supabase */
  supabaseAnonKey: string;
}
