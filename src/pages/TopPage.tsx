import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { fmt } from '../core/nutrients';
import type { Meal } from '../core/types';
import { addDays, defaultWeekOf, monthAfterMove, parseYmd, weeksOfMonth, ymd } from '../lib/dates';
import { Button, Dialog, Icon, IconButton, TopBar } from '../ui';
import { DayTotals, WeekGrid } from './WeekGrid';

export function useWeekNav() {
  const [sp, setSp] = useSearchParams();
  const now = new Date();
  const year = Number(sp.get('y')) || now.getFullYear();
  const month = Number(sp.get('m')) || now.getMonth() + 1;
  const start = sp.get('w') ? parseYmd(sp.get('w')!) : defaultWeekOf(year, month);
  const set = (y: number, m: number, w: Date) => setSp({ y: String(y), m: String(m), w: ymd(w) }, { replace: true });
  const move = (dir: 1 | -1) => {
    const ns = addDays(start, 7 * dir);
    const ym = monthAfterMove(ns, year, month, dir);
    set(ym.year, ym.month, ns);
  };
  return {
    year, month, start, set, move,
    selectMonth: (y: number, m: number) => set(y, m, defaultWeekOf(y, m)),
    qs: `y=${year}&m=${month}&w=${ymd(start)}`,
  };
}

export function MonthPicker({ year, month, onSelect }: { year: number; month: number; onSelect: (y: number, m: number) => void }) {
  const [open, setOpen] = useState(false);
  const [y, setY] = useState(year);
  const prev = month === 1 ? [year - 1, 12] : [year, month - 1];
  const next = month === 12 ? [year + 1, 1] : [year, month + 1];
  return (
    <div className="month-switch">
      <IconButton icon="chevron_left" label="前の月" onClick={() => onSelect(prev[0], prev[1])} />
      <Button variant="tonal" size="md" icon="calendar_month" onClick={() => { setY(year); setOpen(true); }} aria-label="年月を選択">
        <span className="num">{year}年 {month}月</span>
      </Button>
      <IconButton icon="chevron_right" label="次の月" onClick={() => onSelect(next[0], next[1])} />
      <Dialog open={open} onClose={() => setOpen(false)} title="年月を選択" icon="calendar_month">
        <div className="row" style={{ justifyContent: 'center', marginBottom: 16 }}>
          <IconButton icon="remove" label="前の年" variant="outlined" onClick={() => setY(y - 1)} />
          <span className="headline-s emph num" style={{ minWidth: 120, textAlign: 'center' }}>{y}年</span>
          <IconButton icon="add" label="次の年" variant="outlined" onClick={() => setY(y + 1)} />
        </div>
        <div className="month-grid">
          {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
            <Button
              key={m}
              variant={y === year && m === month ? 'filled' : 'outlined'}
              onClick={() => { onSelect(y, m); setOpen(false); }}
            >
              {m}月
            </Button>
          ))}
        </div>
      </Dialog>
    </div>
  );
}

export function WeekHeader({ nav }: { nav: ReturnType<typeof useWeekNav> }) {
  const weeks = weeksOfMonth(nav.year, nav.month);
  const end = addDays(nav.start, 6);
  return (
    <div className="row wrap" style={{ justifyContent: 'space-between', margin: '4px 0 12px' }}>
      <MonthPicker year={nav.year} month={nav.month} onSelect={nav.selectMonth} />
      <div className="row">
        <span className="title-s week-range num">
          {nav.start.getMonth() + 1}/{nav.start.getDate()} – {end.getMonth() + 1}/{end.getDate()}
        </span>
        <div className="week-dots" role="tablist" aria-label="週を選択">
          {weeks.map((w, i) => (
            <button
              key={ymd(w)}
              role="tab"
              aria-label={`第${i + 1}週`}
              aria-current={ymd(w) === ymd(nav.start)}
              onClick={() => nav.set(nav.year, nav.month, w)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function TopPage() {
  const nav = useWeekNav();
  const navigate = useNavigate();
  const open = (date?: string, meal?: Meal) =>
    navigate(`/plan?${nav.qs}${date ? `&d=${date}&meal=${meal}` : ''}`);
  return (
    <>
      <TopBar title="献立表" large actions={<IconButton icon="restaurant_menu" label="レシピ" onClick={() => navigate('/recipes')} />} />
      <div className="page">
        <WeekHeader nav={nav} />
        <WeekGrid
          start={nav.start}
          month={nav.month}
          onPrev={() => nav.move(-1)}
          onNext={() => nav.move(1)}
          onDayHeaderClick={(d) => open(d, 0)}
          renderCell={(day, meal) => {
            const list = day.meals[meal];
            return (
              <div className="col" style={{ gap: 2, height: '100%', cursor: 'pointer' }} onClick={() => open(day.date, meal)} role="button" tabIndex={0}
                aria-label={`${day.date} ${['朝食', '昼食', '夕食'][meal]}を編集`}
                onKeyDown={(e) => e.key === 'Enter' && open(day.date, meal)}>
                {list.length === 0 && <span className="body-s muted" style={{ margin: 'auto' }}><Icon name="add" size={18} /></span>}
                {list.map((e) => (
                  <div key={e.item.id} className="dish-line body-s">
                    <span className="name">{e.recipe?.title ?? '(削除済み)'}</span>
                    {e.item.multiplier !== 1 && <span className="label-s muted">×{e.item.multiplier}</span>}
                  </div>
                ))}
                {list.length > 0 && (
                  <span className="meal-kcal label-s num">{fmt(list.reduce((s, e) => s + e.nutrients.energy, 0), 0)} kcal</span>
                )}
              </div>
            );
          }}
          renderTotals={(day) => <DayTotals day={day} />}
        />
        <p className="body-s muted mt-16">
          <Icon name="info" size={16} /> 赤字は1日の目標値から±10%以上ずれている項目です（食塩は上限、食物繊維・カルシウム・鉄は下限のみ判定）。
          目標値は<Link to="/settings">設定</Link>で変更できます。
        </p>
      </div>
      <button className="fab with-arrows" onClick={() => open()}>
        <Icon name="edit_calendar" />
        献立を編集
      </button>
    </>
  );
}
