import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useApp, useLive } from '../app/context';
import { hasIssue, judgeAll, type Status } from '../core/judge';
import { KEY_NUTRIENTS, addKey, emptyNutrients, fmt, toKey } from '../core/nutrients';
import { MEAL_LABELS, type Meal, type MenuItem, type NutrientKey, type Nutrients, type Recipe } from '../core/types';
import { listRecipes, menuInRange } from '../db/repo';
import { WEEKDAYS, addDays, isToday, weekDays, ymd } from '../lib/dates';
import { Icon, IconButton } from '../ui';

export interface CellEntry {
  item: MenuItem;
  recipe: Recipe | undefined;
  nutrients: Nutrients;
}
export interface DayData {
  date: string;
  meals: CellEntry[][];
  total: Nutrients;
  status: Record<NutrientKey, Status>;
  empty: boolean;
}

export function useWeekData(start: Date) {
  const end = addDays(start, 6);
  const items = useLive(() => menuInRange(ymd(start), ymd(end)), [ymd(start)]);
  const recipes = useLive(() => listRecipes(), []);
  const { targets } = useApp();
  return useMemo(() => {
    if (!items || !recipes) return null;
    const byId = new Map(recipes.map((r) => [r.id, r]));
    const days: DayData[] = weekDays(start).map((d) => {
      const date = ymd(d);
      const meals: CellEntry[][] = [[], [], []];
      let total = emptyNutrients();
      for (const it of items.filter((x) => x.date === date)) {
        const recipe = byId.get(it.recipeId);
        const n = toKey(recipe?.nutrition);
        const scaled = addKey(emptyNutrients(), n, it.multiplier);
        meals[it.meal].push({ item: it, recipe, nutrients: scaled });
        total = addKey(total, scaled);
      }
      const empty = meals.every((m) => m.length === 0);
      return { date, meals, total, status: judgeAll(total, targets), empty };
    });
    return { days, recipes, byId };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, recipes, targets, ymd(start)]);
}

export function StatusValue({ status, children }: { status: Status; children: ReactNode }) {
  return (
    <span className={status === 'ok' ? 'ok-text' : 'ng-text'}>
      {children}
      {status === 'over' && <Icon name="arrow_upward" size={12} />}
      {status === 'under' && <Icon name="arrow_downward" size={12} />}
    </span>
  );
}

export function DayTotals({ day, compact, action }: { day: DayData; compact?: boolean; action?: ReactNode }) {
  const { targets } = useApp();
  if (day.empty) return <div className="totals muted body-s">未入力</div>;
  const e = KEY_NUTRIENTS[0];
  return (
    <div className="totals">
      <div className="kcal title-m emph num" title={`目標 ${fmt(targets.energy, 0)} kcal`}>
        <StatusValue status={day.status.energy}>{fmt(day.total.energy, 0)}</StatusValue>
        <span className="label-s muted"> {e.unit}</span>
      </div>
      <dl className={`nut-list ${compact ? 'compact' : ''}`}>
        {KEY_NUTRIENTS.slice(1).map((d) => (
          <div key={d.key} title={`${d.label} 目標 ${fmt(targets[d.key], d.digits)}${d.unit}${d.judge === 'upper' ? '未満' : d.judge === 'lower' ? '以上' : ''}`}>
            <dt className="label-s muted">{d.short}</dt>
            <dd className="body-s num">
              <StatusValue status={day.status[d.key]}>{fmt(day.total[d.key], d.digits)}</StatusValue>
            </dd>
          </div>
        ))}
      </dl>
      {action}
      {hasIssue(day.status) && !action && <span className="visually-hidden">要調整</span>}
    </div>
  );
}

export function WeekGrid({
  start, month, onPrev, onNext, renderCell, renderTotals, onDayHeaderClick,
}: {
  start: Date;
  month?: number;
  onPrev: () => void;
  onNext: () => void;
  renderCell: (day: DayData, meal: Meal) => ReactNode;
  renderTotals: (day: DayData) => ReactNode;
  onDayHeaderClick?: (date: string) => void;
}) {
  const data = useWeekData(start);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const [anim, setAnim] = useState<'' | 'from-left' | 'from-right'>('');
  const go = (dir: 1 | -1) => {
    setAnim(dir > 0 ? 'from-right' : 'from-left');
    if (dir > 0) onNext();
    else onPrev();
  };
  const days = weekDays(start);
  return (
    <div className="week-wrap">
      <IconButton className="week-arrow" icon="chevron_left" label="前の週" variant="tonal" size="md" onClick={() => go(-1)} />
      <div
        className="week-scroll"
        onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
        onTouchEnd={(e) => {
          const t = touch.current;
          touch.current = null;
          if (!t) return;
          const dx = e.changedTouches[0].clientX - t.x;
          const dy = e.changedTouches[0].clientY - t.y;
          const el = e.currentTarget;
          const atEdge = dx > 0 ? el.scrollLeft <= 0 : el.scrollLeft + el.clientWidth >= el.scrollWidth - 1;
          if (Math.abs(dx) > 80 && Math.abs(dx) > Math.abs(dy) * 2 && atEdge) go(dx > 0 ? -1 : 1);
        }}
      >
        <div className={`week-grid ${anim}`} key={ymd(start)} onAnimationEnd={() => setAnim('')}>
          <div className="corner" />
          {days.map((d) => {
            const out = month != null && d.getMonth() + 1 !== month;
            return (
              <div
                key={ymd(d)}
                className={`day-head ${out ? 'out' : ''} ${isToday(d) ? 'today' : ''} ${d.getDay() === 0 ? 'sun' : d.getDay() === 6 ? 'sat' : ''}`}
                onClick={() => onDayHeaderClick?.(ymd(d))}
              >
                <span className="label-s month">{d.getDate() === 1 || d.getDay() === 0 ? `${d.getMonth() + 1}月` : ' '}</span>
                <span className="date headline-s emph num">{d.getDate()}</span>
                <span className="label-m wd">{WEEKDAYS[d.getDay()]}</span>
              </div>
            );
          })}
          {([0, 1, 2] as Meal[]).map((meal) => (
            <Row key={meal} label={MEAL_LABELS[meal]} icon={['wb_twilight', 'light_mode', 'dark_mode'][meal]}>
              {data
                ? data.days.map((day, i) => (
                    <div key={day.date} className={`cell ${month != null && days[i].getMonth() + 1 !== month ? 'out' : ''}`}>
                      {renderCell(day, meal)}
                    </div>
                  ))
                : days.map((d) => <div key={ymd(d)} className="cell skeleton" />)}
            </Row>
          ))}
          <Row label="1日合計" icon="monitoring" className="total-row">
            {data
              ? data.days.map((day) => (
                  <div key={day.date} className={`cell total ${!day.empty && hasIssue(day.status) ? 'issue' : ''}`}>
                    {renderTotals(day)}
                  </div>
                ))
              : days.map((d) => <div key={ymd(d)} className="cell total skeleton" />)}
          </Row>
        </div>
      </div>
      <IconButton className="week-arrow" icon="chevron_right" label="次の週" variant="tonal" size="md" onClick={() => go(1)} />
    </div>
  );
}

function Row({ label, icon, children, className = '' }: { label: string; icon: string; children: ReactNode; className?: string }) {
  return (
    <>
      <div className={`row-head ${className}`}>
        <Icon name={icon} />
        <span className="label-m emph">{label}</span>
      </div>
      {children}
    </>
  );
}
