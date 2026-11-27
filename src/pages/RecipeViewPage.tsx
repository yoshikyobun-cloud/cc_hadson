import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useApp, useLive } from '../app/context';
import { calcRecipe } from '../core/calc';
import { shortFoodName } from '../core/foodSearch';
import { fmt } from '../core/nutrients';
import { uid } from '../core/text';
import type { Food } from '../core/types';
import { allTags, components, deleteRecipe, foodDetail, getRecipe, saveRecipe } from '../db/repo';
import { Button, Dialog, Icon, IconButton, LoadingIndicator, TopBar, useSnackbar } from '../ui';
import { NutritionPanel } from './RecipeEditPage';
import { RecipeThumb } from './RecipesPage';

function amountLabel(unit: string, amount: string) {
  if (['少々', 'ひとつまみ', '適量', '適宜'].includes(unit)) return unit;
  if (['大さじ', '小さじ', 'カップ'].includes(unit)) return `${unit}${amount}`;
  return `${amount}${unit}`;
}

function FoodDetailDialog({ food, onClose }: { food: Food; onClose: () => void }) {
  const data = useLive(async () => {
    const [c, d] = await Promise.all([components(), foodDetail(food.code)]);
    return { ...c, d };
  }, [food.code]);
  return (
    <Dialog open onClose={onClose} wide title={shortFoodName(food.name)} icon="science">
      <p className="body-s muted">食品番号 {food.code}・可食部100gあたり・廃棄率 {food.refuse}%{food.wcr ? `・重量変化率 ${food.wcr}%` : ''}</p>
      {!data && <LoadingIndicator />}
      {data?.tables.filter((t) => data.d[t.tbl]).map((t) => (
        <details key={t.tbl} open={t.tbl === 'main'} className="mt-8">
          <summary className="title-s" style={{ cursor: 'pointer' }}>{t.title}</summary>
          <table className="nut-table body-s">
            <tbody>
              {data.comps.filter((c) => c.tbl === t.tbl && data.d[t.tbl][c.comp] != null).map((c) => (
                <tr key={c.comp}>
                  <th>{c.label || c.comp}</th>
                  <td className="v">{String(data.d[t.tbl][c.comp])}</td>
                  <td className="muted">{c.unit}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      ))}
      <p className="body-s muted">Tr: 微量、(数値): 推計値、-: 未測定</p>
    </Dialog>
  );
}

export default function RecipeViewPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const snack = useSnackbar();
  const { foods } = useApp();
  const recipe = useLive(() => getRecipe(id!), [id], ['recipes']);
  const calc = useMemo(() => (recipe ? calcRecipe(recipe, foods) : null), [recipe, foods]);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [detail, setDetail] = useState<Food | null>(null);
  const allComps = useLive(() => components(), [], []);
  if (recipe === undefined) return <div className="splash"><LoadingIndicator /></div>;
  if (recipe === null) return <div className="empty-state">レシピが見つかりません</div>;

  const exportPdf = async () => {
    setBusy(true);
    try {
      const { download, recipePdf } = await import('../lib/pdf');
      download(await recipePdf(recipe), `${recipe.title || 'recipe'}.pdf`);
    } catch (e) {
      snack(e instanceof Error ? e.message : 'PDFの作成に失敗しました');
    } finally {
      setBusy(false);
    }
  };
  const duplicate = async () => {
    const copy = { ...recipe, id: uid(), title: `${recipe.title}（コピー）`, thumbImageId: null, steps: recipe.steps.map((s) => ({ ...s, imageId: null })), createdAt: Date.now() };
    const saved = await saveRecipe(copy, foods);
    navigate(`/recipes/${saved.id}/edit`);
  };
  const mainComps = allComps?.comps.filter((c) => c.tbl === 'main' && !['REFUSE', 'ENERC'].includes(c.comp)) ?? [];

  return (
    <>
      <TopBar
        title={recipe.title}
        leading={<IconButton icon="arrow_back" label="戻る" onClick={() => navigate(-1)} />}
        actions={
          <>
            <IconButton icon="picture_as_pdf" label="PDF出力（A4）" onClick={exportPdf} disabled={busy} />
            <IconButton icon="content_copy" label="複製" onClick={duplicate} />
            <IconButton icon="delete" label="削除" onClick={() => setConfirm(true)} />
            <Button variant="filled" icon="edit" onClick={() => navigate(`/recipes/${recipe.id}/edit`)}>編集</Button>
          </>
        }
      />
      <div className="page editor">
        <div className="col gap-16">
          {recipe.thumbImageId && <div className="hero"><RecipeThumb id={recipe.thumbImageId} /></div>}
          <div className="row wrap">
            <span className="chip selected">{recipe.category}</span>
            <span className="chip">{recipe.servings}人分</span>
            {recipe.eatBroth && <span className="chip">煮汁ごと</span>}
            {allTags(recipe).filter((t) => t !== recipe.category).map((t) => (
              <button key={t} className="chip small state" onClick={() => navigate(`/recipes?q=${encodeURIComponent(t)}`)}>#{t}</button>
            ))}
          </div>
          <div className="section">
            <h2 className="title-m emph"><Icon name="grocery" />材料（{recipe.servings}人分）</h2>
            <table className="nut-table body-m">
              <tbody>
                {recipe.ingredients.map((g, i) => {
                  const it = calc?.items[i];
                  return (
                    <tr key={g.id}>
                      <th>
                        {g.displayName}
                        {it?.food && (
                          <div className="body-s muted">
                            <button className="chip small state" style={{ height: 20 }} onClick={() => setDetail(it.variant ?? it.food)}>
                              {shortFoodName((it.variant ?? it.food)!.name)}
                            </button>
                            {it.role !== 'normal' ? ' 計算対象外' : it.intake != null ? ` 摂取 ${fmt(it.intake, 1)}g` : ''}
                          </div>
                        )}
                      </th>
                      <td className="v">{amountLabel(g.unit, g.amountText)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="section">
            <h2 className="title-m emph"><Icon name="format_list_numbered" />作り方</h2>
            {recipe.steps.filter((s) => s.text || s.imageId).map((s, i) => (
              <div key={i} className="step-row">
                <div className="step-num">{i + 1}</div>
                <p className="body-l" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{s.text}</p>
                {s.imageId ? <div className="thumb-ph" style={{ cursor: 'default' }}><RecipeThumb id={s.imageId} /></div> : <span />}
              </div>
            ))}
          </div>
          <details className="section">
            <summary className="title-m emph" style={{ cursor: 'pointer' }}>全成分（1人分）</summary>
            <table className="nut-table body-s">
              <tbody>
                {mainComps.map((c) => (
                  <tr key={c.comp}>
                    <th>{c.label || (c.comp === 'ENERC_KCAL' ? 'エネルギー' : c.comp)}</th>
                    <td className="v">{fmt(recipe.nutrition?.[c.col] ?? 0, 2)}</td>
                    <td className="muted">{c.unit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </div>
        <div className="side col gap-16">
          <NutritionPanel recipe={recipe} calcTotalWarnings={calc?.warnings ?? []} />
          <Button variant="tonal" size="md" icon="picture_as_pdf" onClick={exportPdf} disabled={busy}>
            {busy ? 'PDFを作成中…' : 'A4 PDFで出力'}
          </Button>
          <p className="body-s muted">栄養価は「日本食品標準成分表（八訂）増補2023年」をもとに、廃棄率・調理による重量変化率を考慮して算出した推定値です。</p>
        </div>
      </div>
      {detail && <FoodDetailDialog food={detail} onClose={() => setDetail(null)} />}
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="レシピを削除しますか？"
        icon="delete"
        footer={
          <>
            <Button variant="text" onClick={() => setConfirm(false)}>キャンセル</Button>
            <Button variant="danger" onClick={async () => { await deleteRecipe(recipe); snack('削除しました'); navigate('/recipes'); }}>削除</Button>
          </>
        }
      >
        <p className="body-m">献立に登録されている「{recipe.title}」も献立表から削除されます。</p>
      </Dialog>
    </>
  );
}
