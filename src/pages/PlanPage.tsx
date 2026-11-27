import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApp, useLive } from '../app/context';
import { hasIssue } from '../core/judge';
import { KEY_NUTRIENTS, fmt, toKey } from '../core/nutrients';
import { recommend, type Candidate, type DayEntry, type Suggestion } from '../core/recommend';
import { MEAL_LABELS, type Category, type Meal, type Recipe } from '../core/types';
import { addMenuItem, allTags, imageUrl, listRecipes, removeMenuItem, updateMenuItem } from '../db/repo';
import { parseYmd, WEEKDAYS } from '../lib/dates';
import { Button, Dialog, Icon, IconButton, Menu, TopBar, useSnackbar } from '../ui';
import { WeekHeader, useWeekNav } from './TopPage';
import { DayTotals, StatusValue, WeekGrid, type CellEntry, type DayData } from './WeekGrid';

const MULTS = [0.5, 1, 1.5, 2];

export default function PlanPage() {
  const nav = useWeekNav();
  const [sp] = useSearchParams();
  const navigate = useNavigate();
  const snack = useSnackbar();
  const start = nav.start;
  const [adding, setAdding] = useState<{ date: string; meal: Meal } | null>(() =>
    sp.get('d') && sp.get('meal') ? { date: sp.get('d')!, meal: Number(sp.get('meal')) as Meal } : null,
  );
  const [focus, setFocus] = useState<string | null>(sp.get('d') ? `${sp.get('d')}:${sp.get('meal')}` : null);
  const [menu, setMenu] = useState<{ el: HTMLElement; entry: CellEntry } | null>(null);
  const [rec, setRec] = useState<DayData | null>(null);

  const move = nav.move;
  const here = `/plan?${nav.qs}`;

  return (
    <>
      <TopBar
        title="献立入力"
        leading={<IconButton icon="arrow_back" label="献立表へ戻る" onClick={() => navigate(`/?${nav.qs}`)} />}
        actions={<Button variant="text" icon="add_notes" onClick={() => navigate(`/recipes/new?return=${encodeURIComponent(here)}`)}>レシピ登録</Button>}
      />
      <div className="page">
        <WeekHeader nav={nav} />
        <WeekGrid
          start={start}
          month={nav.month}
          onPrev={() => move(-1)}
          onNext={() => move(1)}
          renderCell={(day, meal) => (
            <div className={`col ${focus === `${day.date}:${meal}` ? 'focus' : ''}`} style={{ gap: 4, height: '100%' }}>
              {day.meals[meal].map((e) => (
                <button
                  key={e.item.id}
                  className="dish-chip state"
                  onClick={(ev) => setMenu({ el: ev.currentTarget, entry: e })}
                  title={`${e.recipe?.title ?? ''} ${fmt(e.nutrients.energy, 0)}kcal`}
                >
                  <span className="name">{e.recipe?.title ?? '(削除済み)'}</span>
                  {e.item.multiplier !== 1 && <span className="mult">×{e.item.multiplier}</span>}
                  <Icon name="more_vert" size={18} />
                </button>
              ))}
              <Button
                variant="text"
                size="xs"
                icon="add"
                className="add-dish"
                onClick={() => { setFocus(`${day.date}:${meal}`); setAdding({ date: day.date, meal }); }}
                aria-label={`${day.date} ${MEAL_LABELS[meal]}に料理を追加`}
              >
                追加
              </Button>
            </div>
          )}
          renderTotals={(day) => (
            <DayTotals
              day={day}
              action={
                !day.empty && hasIssue(day.status) ? (
                  <Button variant="tertiary" size="xs" icon="auto_awesome" onClick={() => setRec(day)}>レコメンド</Button>
                ) : undefined
              }
            />
          )}
        />
      </div>
      <Menu
        anchor={menu?.el ?? null}
        onClose={() => setMenu(null)}
        items={
          menu
            ? [
                ...MULTS.map((m) => ({
                  label: `${m}人前（×${m}）`,
                  icon: 'scale',
                  checked: menu.entry.item.multiplier === m,
                  onClick: () => updateMenuItem(menu.entry.item.id, { multiplier: m }),
                })),
                { label: 'レシピを見る', icon: 'menu_book', onClick: () => navigate(`/recipes/${menu.entry.item.recipeId}`) },
                {
                  label: '削除', icon: 'delete', danger: true,
                  onClick: async () => {
                    const it = menu.entry.item;
                    await removeMenuItem(it.id);
                    snack(`「${menu.entry.recipe?.title ?? ''}」を削除しました`, { label: '元に戻す', onClick: () => addMenuItem(it.date, it.meal, it.recipeId, it.multiplier) });
                  },
                },
              ]
            : []
        }
      />
      {adding && (
        <AddDishDialog
          target={adding}
          onClose={() => setAdding(null)}
          onCreate={(title) =>
            navigate(`/recipes/new?title=${encodeURIComponent(title)}&return=${encodeURIComponent(`${here}&d=${adding.date}&meal=${adding.meal}`)}`)
          }
        />
      )}
      {rec && <RecommendDialog day={rec} onClose={() => setRec(null)} />}
    </>
  );
}

function Thumb({ id }: { id?: string | null }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (id) imageUrl(id).then(setUrl);
  }, [id]);
  return <div className="lead">{url ? <img src={url} alt="" /> : <Icon name="restaurant" />}</div>;
}

const CATS: (Category | '')[] = ['', '主食', '主菜', '副菜', '汁物', 'デザート', 'その他'];

function AddDishDialog({ target, onClose, onCreate }: { target: { date: string; meal: Meal }; onClose: () => void; onCreate: (title: string) => void }) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<Category | ''>('');
  const [mult, setMult] = useState(1);
  const recipes = useLive(() => listRecipes(q, cat), [q, cat]);
  const snack = useSnackbar();
  const d = parseYmd(target.date);
  const add = async (r: Recipe) => {
    await addMenuItem(target.date, target.meal, r.id, mult);
    snack(`${d.getMonth() + 1}/${d.getDate()} ${MEAL_LABELS[target.meal]}に「${r.title}」を追加しました`);
  };
  return (
    <Dialog
      open
      onClose={onClose}
      icon="add_circle"
      title={`${d.getMonth() + 1}/${d.getDate()}(${WEEKDAYS[d.getDay()]}) ${MEAL_LABELS[target.meal]}`}
      footer={<Button variant="filled" onClick={onClose}>完了</Button>}
    >
      <div className="search-bar">
        <Icon name="search" />
        <input autoFocus placeholder="レシピ名・タグで検索（例: 唐揚げ、副菜）" value={q} onChange={(e) => setQ(e.target.value)} aria-label="レシピ検索" />
        {q && <IconButton icon="close" label="クリア" onClick={() => setQ('')} />}
      </div>
      <div className="chip-row mt-8">
        {CATS.map((c) => (
          <button key={c || 'all'} className={`chip state ${cat === c ? 'selected' : ''}`} onClick={() => setCat(c)}>
            {cat === c && <Icon name="check" />}
            {c || 'すべて'}
          </button>
        ))}
      </div>
      <div className="row mt-8">
        <span className="label-m muted">量</span>
        <div className="btn-group">
          {MULTS.map((m) => (
            <button key={m} className="btn state xs" aria-pressed={mult === m} onClick={() => setMult(m)}>×{m}</button>
          ))}
        </div>
      </div>
      <div className="col mt-8" style={{ gap: 2 }}>
        {recipes?.map((r) => (
          <button key={r.id} className="list-item state" onClick={() => add(r)}>
            <Thumb id={r.thumbImageId} />
            <div className="grow">
              <div className="title-s">{r.title}</div>
              <div className="body-s muted">
                {r.category}・{fmt((r.nutrition?.ENERC_KCAL ?? 0) * mult, 0)} kcal・{allTags(r).slice(1, 4).join(' ')}
              </div>
            </div>
            <Icon name="add" />
          </button>
        ))}
        {recipes && recipes.length === 0 && (
          <div className="empty-state">
            <Icon name="search_off" />
            <p className="body-m">{q ? `「${q}」に一致するレシピがありません` : 'まだレシピが登録されていません'}</p>
            <Button variant="filled" icon="add" onClick={() => onCreate(q)}>{q ? `「${q}」を新規レシピとして作成` : 'レシピを作成'}</Button>
          </div>
        )}
        {recipes && recipes.length > 0 && q && (
          <Button variant="text" icon="add" onClick={() => onCreate(q)} className="mt-8">「{q}」を新規レシピとして作成</Button>
        )}
      </div>
    </Dialog>
  );
}

function RecommendDialog({ day, onClose }: { day: DayData; onClose: () => void }) {
  const { targets } = useApp();
  const recipes = useLive(() => listRecipes(), []);
  const snack = useSnackbar();
  const suggestions = useMemo<Suggestion[]>(() => {
    if (!recipes) return [];
    const entries: DayEntry[] = day.meals.flatMap((list, meal) =>
      list.filter((e) => e.recipe).map((e) => ({
        itemId: e.item.id, meal: meal as Meal, recipeId: e.item.recipeId, title: e.recipe!.title, category: e.recipe!.category, nutrients: e.nutrients,
      })),
    );
    const cands: Candidate[] = recipes.filter((r) => r.nutrition).map((r) => ({ recipeId: r.id, title: r.title, category: r.category, nutrients: toKey(r.nutrition) }));
    return recommend(entries, targets, cands);
  }, [recipes, day, targets]);
  const d = parseYmd(day.date);
  const issues = KEY_NUTRIENTS.filter((n) => day.status[n.key] !== 'ok');
  const apply = async (s: Suggestion) => {
    if (s.kind === 'add') await addMenuItem(day.date, s.meal, s.candidate!.recipeId);
    else if (s.kind === 'replace') await updateMenuItem(s.target!.itemId, { recipeId: s.candidate!.recipeId });
    else await removeMenuItem(s.target!.itemId);
    snack('献立を更新しました');
    onClose();
  };
  return (
    <Dialog open onClose={onClose} wide icon="auto_awesome" title={`${d.getMonth() + 1}/${d.getDate()}(${WEEKDAYS[d.getDay()]}) のレコメンド`}>
      <div className="chip-row">
        {issues.map((n) => (
          <span key={n.key} className="chip small" style={{ color: 'var(--md-sys-color-error)' }}>
            {n.label} <StatusValue status={day.status[n.key]}>{fmt(day.total[n.key], n.digits)}</StatusValue> / {fmt(targets[n.key], n.digits)}{n.unit}
          </span>
        ))}
      </div>
      <div className="mt-16">
        {!recipes && <p>計算中…</p>}
        {recipes && suggestions.length === 0 && (
          <div className="empty-state">
            <Icon name="lightbulb" />
            <p className="body-m">改善できる候補が見つかりませんでした。<br />栄養バランスの異なるレシピを登録すると提案できるようになります。</p>
          </div>
        )}
        {suggestions.map((s, i) => (
          <div className="sugg" key={i}>
            <div className={`kind ${s.kind}`}>
              <Icon name={s.kind === 'add' ? 'add' : s.kind === 'replace' ? 'swap_horiz' : 'remove'} />
            </div>
            <div className="grow">
              <div className="title-s">
                {s.kind === 'replace' && <>{MEAL_LABELS[s.meal]}の「{s.target!.title}」→「{s.candidate!.title}」に変更</>}
                {s.kind === 'add' && <>{MEAL_LABELS[s.meal]}に「{s.candidate!.title}」を追加</>}
                {s.kind === 'remove' && <>{MEAL_LABELS[s.meal]}の「{s.target!.title}」を外す</>}
              </div>
              <div className="body-s muted">{s.reason}</div>
              <div className="row wrap body-s mt-8" style={{ gap: 10 }}>
                {KEY_NUTRIENTS.map((n) => (
                  <span key={n.key} className="num">
                    {n.short} <StatusValue status={s.afterStatus[n.key]}>{fmt(s.after[n.key], n.digits)}</StatusValue>
                  </span>
                ))}
              </div>
            </div>
            <Button variant="tonal" size="xs" onClick={() => apply(s)}>適用</Button>
          </div>
        ))}
      </div>
    </Dialog>
  );
}
