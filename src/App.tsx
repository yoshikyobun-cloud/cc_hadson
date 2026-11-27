import { HashRouter, NavLink, Route, Routes } from 'react-router-dom';
import { AppProvider } from './app/context';
import PlanPage from './pages/PlanPage';
import RecipeEditPage from './pages/RecipeEditPage';
import RecipesPage from './pages/RecipesPage';
import RecipeViewPage from './pages/RecipeViewPage';
import SettingsPage from './pages/SettingsPage';
import TopPage from './pages/TopPage';
import { Button, Icon, LoadingIndicator, SnackbarProvider } from './ui';

const NAV = [
  { to: '/', icon: 'calendar_view_week', label: '献立表', end: true, match: (p: string) => p === '/' || p.startsWith('/plan') },
  { to: '/recipes', icon: 'menu_book', label: 'レシピ', end: false },
  { to: '/settings', icon: 'settings', label: '設定', end: false },
];

function NavItems() {
  return (
    <>
      {NAV.map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          end={n.end}
          className={({ isActive }) => `nav-item ${isActive || (n.match && n.match(location.hash.slice(1).split('?')[0] || '/')) ? 'active' : ''}`}
        >
          <span className="pill state"><Icon name={n.icon} /></span>
          {n.label}
        </NavLink>
      ))}
    </>
  );
}

function Splash({ error, step }: { error?: string; step: string }) {
  return (
    <div className="splash">
      <div className="col" style={{ alignItems: 'center', gap: 16 }}>
        {error ? <Icon name="error" size={56} /> : <LoadingIndicator />}
        <div className="title-l emph">こんだて帖</div>
        <div className="body-m muted">{error ? `起動に失敗しました: ${error}` : step}</div>
        {error && <Button variant="filled" icon="refresh" onClick={() => location.reload()}>再読み込み</Button>}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <SnackbarProvider>
      <AppProvider fallback={(s) => <Splash {...s} />}>
        <HashRouter>
          <div className="app">
            <nav className="nav-rail" aria-label="メイン">
              <div style={{ marginBottom: 16 }}>
                <img src="./icon.svg" alt="" width={40} height={40} />
              </div>
              <NavItems />
            </nav>
            <main className="main">
              <Routes>
                <Route path="/" element={<TopPage />} />
                <Route path="/plan" element={<PlanPage />} />
                <Route path="/recipes" element={<RecipesPage />} />
                <Route path="/recipes/new" element={<RecipeEditPage />} />
                <Route path="/recipes/:id" element={<RecipeViewPage />} />
                <Route path="/recipes/:id/edit" element={<RecipeEditPage />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Routes>
            </main>
            <nav className="nav-bar" aria-label="メイン">
              <NavItems />
            </nav>
          </div>
        </HashRouter>
      </AppProvider>
    </SnackbarProvider>
  );
}
