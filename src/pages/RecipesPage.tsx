import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useLive } from '../app/context';
import { fmt } from '../core/nutrients';
import type { Category, Recipe } from '../core/types';
import { allTags, imageUrl, listRecipes } from '../db/repo';
import { Icon, IconButton, TopBar } from '../ui';

const CATS: (Category | '')[] = ['', '主食', '主菜', '副菜', '汁物', 'デザート', 'その他'];

export function RecipeThumb({ id, icon = 'restaurant' }: { id?: string | null; icon?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    if (id) imageUrl(id).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [id]);
  return url ? <img src={url} alt="" loading="lazy" /> : <Icon name={icon} size={40} />;
}

function RecipeCard({ r }: { r: Recipe }) {
  return (
    <Link to={`/recipes/${r.id}`} className="card filled interactive recipe-card">
      <div className="thumb"><RecipeThumb id={r.thumbImageId} /></div>
      <div className="meta">
        <div className="title-m emph">{r.title}</div>
        <div className="body-s muted num">{r.category}・1人分 {fmt(r.nutrition?.ENERC_KCAL ?? 0, 0)} kcal・塩分 {fmt(r.nutrition?.NACL_EQ ?? 0, 1)}g</div>
        <div className="chip-row" style={{ gap: 4 }}>
          {allTags(r).filter((t) => t !== r.category).slice(0, 4).map((t) => <span key={t} className="chip small">{t}</span>)}
        </div>
      </div>
    </Link>
  );
}

export default function RecipesPage() {
  const [sp, setSp] = useSearchParams();
  const q = sp.get('q') ?? '';
  const cat = (sp.get('c') ?? '') as Category | '';
  const recipes = useLive(() => listRecipes(q, cat), [q, cat]);
  const navigate = useNavigate();
  const update = (p: Record<string, string>) => setSp({ ...Object.fromEntries(sp), ...p }, { replace: true });
  return (
    <>
      <TopBar title="レシピ" large />
      <div className="page">
        <div className="search-bar">
          <Icon name="search" />
          <input value={q} onChange={(e) => update({ q: e.target.value })} placeholder="タイトル・タグ・材料で検索" aria-label="レシピ検索" />
          {q && <IconButton icon="close" label="クリア" onClick={() => update({ q: '' })} />}
        </div>
        <div className="chip-row mt-16">
          {CATS.map((c) => (
            <button key={c || 'all'} className={`chip state ${cat === c ? 'selected' : ''}`} onClick={() => update({ c })}>
              {cat === c && <Icon name="check" />}
              {c || 'すべて'}
            </button>
          ))}
        </div>
        <div className="recipe-grid mt-16">{recipes?.map((r) => <RecipeCard key={r.id} r={r} />)}</div>
        {recipes && recipes.length === 0 && (
          <div className="empty-state">
            <Icon name="menu_book" />
            <p className="title-m">{q || cat ? '条件に合うレシピがありません' : 'レシピを登録しましょう'}</p>
            <p className="body-m">登録したレシピは成分表に基づいて1人分の栄養が自動計算され、献立に使えます。</p>
          </div>
        )}
      </div>
      <button className="fab" onClick={() => navigate('/recipes/new')}>
        <Icon name="add" />
        レシピ追加
      </button>
    </>
  );
}
