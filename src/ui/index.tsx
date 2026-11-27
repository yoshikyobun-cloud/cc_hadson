import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export function Icon({ name, fill, className = '', size }: { name: string; fill?: boolean; className?: string; size?: number }) {
  return (
    <span className={`icon ${fill ? 'fill' : ''} ${className}`} aria-hidden="true" style={size ? { fontSize: size } : undefined}>
      {name}
    </span>
  );
}

type BtnVariant = 'filled' | 'tonal' | 'tertiary' | 'outlined' | 'text' | 'elevated' | 'danger' | 'error-text';
export function Button({
  variant = 'filled', size = 'sm', icon, square, className = '', children, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'xs' | 'sm' | 'md' | 'lg'; icon?: string; square?: boolean }) {
  return (
    <button type="button" className={`btn state ${variant} ${size} ${square ? 'square' : ''} ${className}`} {...rest}>
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

export function IconButton({
  icon, label, variant = '', size = '', fill, className = '', ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: string; label: string; variant?: '' | 'filled' | 'tonal' | 'outlined'; size?: '' | 'xs' | 'md' | 'lg'; fill?: boolean }) {
  return (
    <button type="button" className={`icon-btn state ${variant} ${size} ${className}`} aria-label={label} title={label} {...rest}>
      <Icon name={icon} fill={fill} />
    </button>
  );
}

export function LoadingIndicator({ label = '読み込み中' }: { label?: string }) {
  return <div className="loading-indicator" role="progressbar" aria-label={label} />;
}

export function Dialog({
  open, onClose, title, children, footer, wide, sheet = true, icon,
}: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean; sheet?: boolean; icon?: string }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className={`scrim ${sheet ? 'sheet' : ''}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`dialog ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined}>
        <header>
          {icon && <Icon name={icon} className="muted" />}
          <h2 className="headline-s">{title}</h2>
          <IconButton icon="close" label="閉じる" onClick={onClose} />
        </header>
        <div className="body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <label className="switch">
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function Segmented<T extends string | number>({
  value, options, onChange, size = 'xs', label,
}: { value: T; options: { value: T; label: string; icon?: string }[]; onChange: (v: T) => void; size?: 'xs' | 'sm'; label: string }) {
  return (
    <div className="btn-group" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          className={`btn state ${size}`}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.icon && <Icon name={o.icon} />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** アンカー要素に追従するポップアップメニュー */
export function Menu({
  anchor, onClose, items,
}: { anchor: HTMLElement | null; onClose: () => void; items: { label: string; icon?: string; checked?: boolean; onClick: () => void; danger?: boolean }[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  useLayoutEffect(() => {
    if (!anchor) return;
    const r = anchor.getBoundingClientRect();
    const w = ref.current?.offsetWidth ?? 180;
    const h = ref.current?.offsetHeight ?? 200;
    let left = Math.min(r.left, window.innerWidth - w - 8);
    let top = r.bottom + 4;
    if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 4);
    left = Math.max(8, left);
    setPos({ left, top });
  }, [anchor]);
  useEffect(() => {
    if (!anchor) return;
    const close = (e: Event) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const t = setTimeout(() => document.addEventListener('pointerdown', close));
    window.addEventListener('scroll', onClose, true);
    return () => {
      clearTimeout(t);
      document.removeEventListener('pointerdown', close);
      window.removeEventListener('scroll', onClose, true);
    };
  }, [anchor, onClose]);
  if (!anchor) return null;
  return createPortal(
    <div className="menu-pop" ref={ref} style={pos} role="menu">
      {items.map((it) => (
        <button
          key={it.label}
          role="menuitemradio"
          aria-checked={!!it.checked}
          className="state"
          style={it.danger ? { color: 'var(--md-sys-color-error)' } : undefined}
          onClick={() => {
            it.onClick();
            onClose();
          }}
        >
          {it.icon && <Icon name={it.icon} />}
          <span className="label-l">{it.label}</span>
        </button>
      ))}
    </div>,
    document.body,
  );
}

// ---- Snackbar ----
const SnackCtx = createContext<(msg: string, action?: { label: string; onClick: () => void }) => void>(() => {});
export function SnackbarProvider({ children }: { children: ReactNode }) {
  const [snack, setSnack] = useState<{ msg: string; action?: { label: string; onClick: () => void }; key: number } | null>(null);
  const show = useCallback((msg: string, action?: { label: string; onClick: () => void }) => setSnack({ msg, action, key: Date.now() }), []);
  useEffect(() => {
    if (!snack) return;
    const t = setTimeout(() => setSnack(null), 4000);
    return () => clearTimeout(t);
  }, [snack]);
  return (
    <SnackCtx.Provider value={show}>
      {children}
      {snack &&
        createPortal(
          <div className="snackbar" role="status" key={snack.key}>
            <span className="body-m grow">{snack.msg}</span>
            {snack.action && (
              <Button variant="text" size="xs" style={{ color: 'var(--md-sys-color-inverse-primary)' }} onClick={() => { snack.action!.onClick(); setSnack(null); }}>
                {snack.action.label}
              </Button>
            )}
          </div>,
          document.body,
        )}
    </SnackCtx.Provider>
  );
}
export const useSnackbar = () => useContext(SnackCtx);

export function TopBar({ title, leading, actions, large }: { title: ReactNode; leading?: ReactNode; actions?: ReactNode; large?: boolean }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 4);
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return (
    <header className={`top-bar ${scrolled ? 'scrolled' : ''}`}>
      {leading}
      <h1 className={large ? 'headline-m emph' : 'title-l'}>{title}</h1>
      {actions}
    </header>
  );
}
