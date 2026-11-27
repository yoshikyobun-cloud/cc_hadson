import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { FoodDB } from '../core/calc';
import { FoodSearch } from '../core/foodSearch';
import { DEFAULT_PROFILE, effectiveTargets, type Profile } from '../core/targets';
import type { Nutrients } from '../core/types';
import { sql } from '../db/client';
import { getSetting, loadFoods, refreshStaleRecipes, setSetting, subscribe } from '../db/repo';
import { applyTheme, type ThemeMode } from '../lib/theme';

export interface Settings {
  profile: Profile;
  overrides: Partial<Nutrients>;
  seed: string;
  mode: ThemeMode;
}
export const DEFAULT_SETTINGS: Settings = { profile: DEFAULT_PROFILE, overrides: {}, seed: '#6750A4', mode: 'system' };

interface AppState {
  foods: FoodDB;
  search: FoodSearch;
  meta: Record<string, string>;
  persistent: boolean;
  settings: Settings;
  targets: Nutrients;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
}

const Ctx = createContext<AppState | null>(null);
export const useApp = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('AppProvider missing');
  return v;
};

export function AppProvider({ children, fallback }: { children: ReactNode; fallback: (state: { error?: string; step: string }) => ReactNode }) {
  const [state, setState] = useState<Omit<AppState, 'targets' | 'updateSettings'> | null>(null);
  const [step, setStep] = useState('データベースを準備しています');
  const [error, setError] = useState<string>();

  useEffect(() => {
    (async () => {
      try {
        const init = await sql.init();
        setStep('成分表を読み込んでいます');
        const foods = await loadFoods(init.meta.version ?? 'unknown');
        const settings = { ...DEFAULT_SETTINGS, ...(await getSetting<Partial<Settings>>('app', {})) };
        applyTheme(settings.seed, settings.mode);
        setState({ foods, search: new FoodSearch(foods), meta: init.meta, persistent: init.persistent, settings });
        if (init.persistent && navigator.storage?.persist) navigator.storage.persist().catch(() => {});
        refreshStaleRecipes(foods).catch(console.error);
      } catch (e) {
        console.error(e);
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
  }, []);

  useEffect(
    () =>
      subscribe(async (t) => {
        if (t !== 'settings') return;
        const s = { ...DEFAULT_SETTINGS, ...(await getSetting<Partial<Settings>>('app', {})) };
        setState((st) => (st ? { ...st, settings: s } : st));
        applyTheme(s.seed, s.mode);
      }),
    [],
  );

  const value = useMemo<AppState | null>(() => {
    if (!state) return null;
    return {
      ...state,
      targets: effectiveTargets(state.settings.profile, state.settings.overrides),
      updateSettings: async (patch) => {
        const next = { ...state.settings, ...patch };
        await setSetting('app', next);
      },
    };
  }, [state]);

  if (!value) return <>{fallback({ error, step })}</>;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** リポジトリ関数を呼び、関連トピックの変更で再取得するフック */
export function useLive<T>(fn: () => Promise<T>, deps: unknown[], topics: string[] = ['recipes', 'menu']): T | undefined {
  const [v, setV] = useState<T>();
  const [tick, setTick] = useState(0);
  useEffect(() => subscribe((t) => topics.includes(t) && setTick((x) => x + 1)), [topics.join()]);
  useEffect(() => {
    let alive = true;
    fn().then((r) => alive && setV(r)).catch(console.error);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return v;
}
