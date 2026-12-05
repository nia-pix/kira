import { createContext, useContext } from 'react';
import type { Profile, Workplace } from './types';

export interface AppData {
  me: Profile;
  partner: Profile | null;
  profiles: Profile[];
  workplaces: Workplace[];
  signOut: () => Promise<void>;
  /** バイト先を編集したあとに呼ぶ */
  reloadWorkplaces: () => Promise<void>;
}

export const AppContext = createContext<AppData | null>(null);

export function useApp(): AppData {
  const v = useContext(AppContext);
  if (!v) throw new Error('AppContext missing');
  return v;
}
