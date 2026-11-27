import { useRef, useState } from 'react';
import { useApp, useLive } from '../app/context';
import { KEY_NUTRIENTS, fmt } from '../core/nutrients';
import { AGE_BANDS, PAL_LABEL, computeTargets, type AgeBand, type Pal, type Profile, type Sex } from '../core/targets';
import type { NutrientKey } from '../core/types';
import { exportBackup, importBackup, refreshStaleRecipes } from '../db/repo';
import { download } from '../lib/download';
import { SEEDS, type ThemeMode } from '../lib/theme';
import { Button, Dialog, Icon, Segmented, Switch, TopBar, useSnackbar } from '../ui';

export default function SettingsPage() {
  const { settings, updateSettings, targets, meta, persistent, foods } = useApp();
  const snack = useSnackbar();
  const p = settings.profile;
  const base = computeTargets(p);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pendingImport, setPendingImport] = useState<File | null>(null);
  const storage = useLive(async () => (navigator.storage?.estimate ? navigator.storage.estimate() : null), [], ['recipes', 'images']);
  const setProfile = (patch: Partial<Profile>) => updateSettings({ profile: { ...p, ...patch } });
  const setOverride = (k: NutrientKey, v: string) => {
    const o = { ...settings.overrides };
    if (v === '') delete o[k];
    else o[k] = Number(v);
    updateSettings({ overrides: o });
  };
  return (
    <>
      <TopBar title="設定" large />
      <div className="page settings-grid">
        <section className="section">
          <h2 className="title-m emph"><Icon name="person" />1日の目標値</h2>
          <p className="body-s muted" style={{ margin: 0 }}>「日本人の食事摂取基準（2025年版）」の成人の値から自動設定します（参考値）。数値を入力すると上書きできます。</p>
          <Segmented<Sex> label="性別" value={p.sex} onChange={(v) => setProfile({ sex: v })} options={[{ value: 'female', label: '女性' }, { value: 'male', label: '男性' }]} />
          <div className="field">
            <label htmlFor="age">年齢</label>
            <select id="age" value={p.age} onChange={(e) => setProfile({ age: e.target.value as AgeBand })}>
              {AGE_BANDS.map((a) => <option key={a} value={a}>{a.replace('+', '歳以上').replace('-', '〜')}{a.includes('+') ? '' : '歳'}</option>)}
            </select>
          </div>
          <div className="col" style={{ gap: 4 }}>
            <span className="label-m muted">身体活動レベル</span>
            <Segmented<Pal> label="身体活動レベル" value={p.pal} onChange={(v) => setProfile({ pal: v })} options={(['low', 'normal', 'high'] as Pal[]).map((v) => ({ value: v, label: PAL_LABEL[v] }))} />
          </div>
          {p.sex === 'female' && !['65-74', '75+'].includes(p.age) && (
            <Switch checked={p.menstruation} onChange={(v) => setProfile({ menstruation: v })} label="月経あり（鉄の推奨量に反映）" />
          )}
          <div className="target-grid">
            {KEY_NUTRIENTS.map((d) => (
              <div className="field dense" key={d.key}>
                <label htmlFor={`t-${d.key}`}>
                  {d.label}（{d.unit}）{d.judge === 'upper' ? '上限' : d.judge === 'lower' ? '下限' : '±10%'}
                </label>
                <input
                  id={`t-${d.key}`}
                  type="number"
                  inputMode="decimal"
                  placeholder={fmt(base[d.key], d.digits)}
                  value={settings.overrides[d.key] ?? ''}
                  onChange={(e) => setOverride(d.key, e.target.value)}
                />
                <span className="support">適用値: {fmt(targets[d.key], d.digits)}</span>
              </div>
            ))}
          </div>
          {Object.keys(settings.overrides).length > 0 && <Button variant="text" icon="restart_alt" onClick={() => updateSettings({ overrides: {} })}>上書きをすべて解除</Button>}
        </section>

        <section className="section">
          <h2 className="title-m emph"><Icon name="palette" />テーマ</h2>
          <div className="row wrap">
            {SEEDS.map((s) => (
              <button key={s} className="seed" style={{ background: s }} aria-label={`テーマカラー ${s}`} aria-pressed={settings.seed === s} onClick={() => updateSettings({ seed: s })} />
            ))}
          </div>
          <Segmented<ThemeMode>
            label="表示モード"
            value={settings.mode}
            onChange={(v) => updateSettings({ mode: v })}
            options={[{ value: 'system', label: '自動', icon: 'contrast' }, { value: 'light', label: 'ライト', icon: 'light_mode' }, { value: 'dark', label: 'ダーク', icon: 'dark_mode' }]}
          />
        </section>

        <section className="section">
          <h2 className="title-m emph"><Icon name="database" />データ</h2>
          <p className="body-m" style={{ margin: 0 }}>
            <Icon name={persistent ? 'check_circle' : 'warning'} size={18} />{' '}
            {persistent ? 'このブラウザ内（OPFS）に保存されています。' : 'このブラウザでは永続保存できません。閉じるとデータが消えるため、バックアップを書き出してください。'}
          </p>
          {storage && <p className="body-s muted" style={{ margin: 0 }}>使用量 {fmt((storage.usage ?? 0) / 1e6, 1)}MB / {fmt((storage.quota ?? 0) / 1e9, 1)}GB</p>}
          <div className="row wrap">
            <Button variant="tonal" icon="download" onClick={async () => download(await exportBackup(), `kondate-backup-${new Date().toISOString().slice(0, 10)}.sqlite3`)}>
              バックアップを書き出す
            </Button>
            <Button variant="outlined" icon="upload" onClick={() => fileRef.current?.click()}>バックアップから復元</Button>
            <input ref={fileRef} type="file" hidden accept=".sqlite3,.sqlite,.db,application/octet-stream" onChange={(e) => { setPendingImport(e.target.files?.[0] ?? null); e.target.value = ''; }} />
          </div>
          <p className="body-s muted" style={{ margin: 0 }}>別の端末へ移すときは、書き出したファイルをその端末で復元してください。</p>
        </section>

        <section className="section">
          <h2 className="title-m emph"><Icon name="info" />成分表データ</h2>
          <p className="body-m" style={{ margin: 0 }}>{meta.source}</p>
          <p className="body-s muted" style={{ margin: 0 }}>
            データ更新日 {meta.data_updated}・収載 {foods.byCode.size - 1} 食品・DB版 {meta.version}
            <br />
            出典: <a href={meta.source_url} target="_blank" rel="noreferrer">文部科学省 日本食品標準成分表（八訂）増補2023年</a>（本表・アミノ酸成分表編・脂肪酸成分表編・炭水化物成分表編の11ファイルと、重量変化率表を加工して利用）
          </p>
          <Button variant="text" icon="calculate" onClick={async () => snack(`${await refreshStaleRecipes({ ...foods, version: `${foods.version}#${Date.now()}` })}件のレシピを再計算しました`)}>
            全レシピの栄養を再計算
          </Button>
        </section>
      </div>
      <Dialog
        open={!!pendingImport}
        onClose={() => setPendingImport(null)}
        title="バックアップから復元しますか？"
        icon="warning"
        footer={
          <>
            <Button variant="text" onClick={() => setPendingImport(null)}>キャンセル</Button>
            <Button
              variant="danger"
              onClick={async () => {
                try {
                  await importBackup(pendingImport!);
                  snack('復元しました');
                  await refreshStaleRecipes(foods);
                } catch (e) {
                  snack(e instanceof Error ? e.message : '復元に失敗しました');
                } finally {
                  setPendingImport(null);
                }
              }}
            >
              上書きして復元
            </Button>
          </>
        }
      >
        <p className="body-m">現在のレシピ・献立・設定はすべて「{pendingImport?.name}」の内容に置き換わります。</p>
      </Dialog>
    </>
  );
}
