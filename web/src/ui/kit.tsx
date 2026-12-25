"use client";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";
import { icon, type Icon as IconName, type IconWeight } from "../icons.ts";
import { act } from "../store.ts";

export type { IconName };
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function Icon({ name, weight = "regular", className }: { name: IconName; weight?: IconWeight; className?: string }) {
  // Fixed drawings from shared/icons.json, never anything a person typed.
  return <span className={cx("icon", className)} aria-hidden="true" dangerouslySetInnerHTML={{ __html: icon(name, weight) }} />;
}

const BASE = "inline-flex items-center justify-center gap-2 text-center font-semibold cursor-pointer transition-[background-color,border-color,box-shadow,translate] duration-150 enabled:active:translate-y-px disabled:cursor-not-allowed aria-busy:cursor-progress";
const OFF = "disabled:not-aria-busy:bg-sunk disabled:not-aria-busy:text-muted disabled:not-aria-busy:border-line disabled:not-aria-busy:shadow-none";
const TONES = {
  plain: `border-[1.5px] border-edge bg-surface text-ink enabled:hover:border-accent enabled:hover:bg-accent-soft ${OFF}`,
  primary: `border-[1.5px] border-transparent bg-accent text-on-accent font-bold shadow-plank enabled:hover:bg-accent-hover enabled:active:shadow-none ${OFF}`,
  find: `border-[1.5px] border-chosen-edge bg-find text-on-find font-bold shadow-plank enabled:hover:brightness-105 enabled:active:shadow-none ${OFF}`,
  quiet: "border-[1.5px] border-transparent text-muted enabled:hover:bg-sunk enabled:hover:text-ink disabled:opacity-60",
  link: "border-[1.5px] border-transparent text-inherit underline underline-offset-4 enabled:hover:border-current",
  danger: "border-2 border-danger-edge bg-danger-soft text-danger font-bold enabled:hover:border-danger",
  chip: "border-[1.5px] border-edge bg-surface text-ink enabled:hover:border-accent enabled:hover:bg-accent-soft aria-pressed:bg-accent aria-pressed:text-on-accent aria-pressed:border-accent aria-pressed:enabled:hover:bg-accent-hover",
  bare: "",
};
const SIZES = {
  md: "min-h-13 min-w-13 px-4.5 py-2.5 rounded-control",
  sm: "min-h-13 min-w-13 px-3 py-1.5 text-sm rounded-control",
  lg: "min-h-15 px-5 py-3 text-lg rounded-control",
  chip: "min-h-13 min-w-13 px-4 py-1.5 text-sm rounded-full",
  none: "",
};

export type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & {
  /** The name of an action in store.ts, and the value it gets. */
  act?: string;
  v?: string;
  tone?: keyof typeof TONES;
  size?: keyof typeof SIZES;
  pressed?: boolean;
  /** What is happening now. Shown instead of the label, with a spinner. */
  busy?: string;
  icon?: IconName;
  iconWeight?: IconWeight;
};

export function Button({ act: name, v, tone = "plain", size = tone === "chip" ? "chip" : "md", pressed, busy, icon: i, iconWeight, disabled, className, children, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      data-act={name}
      data-v={v}
      aria-pressed={pressed}
      aria-busy={busy ? true : undefined}
      disabled={disabled || Boolean(busy)}
      className={cx(BASE, TONES[tone], SIZES[size], className)}
      onClick={name ? () => void act(name, v) : undefined}
    >
      {busy ? <><Icon name="loader" className="animate-spin" />{busy}</> : <>{i && <Icon name={i} weight={iconWeight} />}{children}</>}
    </button>
  );
}

export const Back = ({ to = "home", children = "Back" }: { to?: string; children?: ReactNode }) => (
  <Button act={to} tone="quiet" size="sm" icon="back" className="-ml-3 -my-2 self-start text-ink">{children}</Button>
);

const CARD = {
  plain: "border-line bg-surface shadow-card",
  accent: "border-accent bg-surface shadow-card",
  danger: "border-danger-edge bg-surface shadow-card",
  chosen: "border-chosen-edge bg-surface shadow-card",
  sunk: "border-line bg-sunk",
};
export function Card({ as: Tag = "section", tone = "plain", className, ...rest }: Omit<ComponentProps<"section">, "ref"> & { as?: "section" | "article"; tone?: keyof typeof CARD }) {
  return <Tag className={cx("card flex flex-col gap-4 rounded-card border-[1.5px] p-4 sm:p-6", CARD[tone], className)} {...rest} />;
}

const PILL = {
  plain: "border-line bg-sunk text-ink",
  ok: "border-accent bg-accent-soft text-accent",
  hybrid: "border-dashed border-hybrid bg-hybrid-soft text-hybrid",
  warn: "border-warn-edge bg-warn-soft text-warn",
};
export const Pill = ({ tone = "plain", icon: i, weight, children }: { tone?: keyof typeof PILL; icon?: IconName; weight?: IconWeight; children: ReactNode }) => (
  <span className={cx("min-w-0 wrap-anywhere pill inline-flex items-center gap-1.5 rounded-full border-[1.5px] px-3 py-1 text-xs font-bold tabular-nums", PILL[tone])}>{i && <Icon name={i} weight={weight} />}{children}</span>
);

const NOTE = {
  "": "border-edge bg-surface",
  ok: "border-ok bg-ok-soft text-ok",
  warn: "border-warn-edge bg-warn-soft text-warn",
  danger: "border-[3px] border-danger-edge bg-danger-soft text-danger font-bold",
};
export const Note = ({ tone = "", icon: i, role, children }: { tone?: keyof typeof NOTE; icon?: IconName; role?: string; children: ReactNode }) => (
  <div role={role} className={cx("flex items-start gap-3 rounded-control border-[1.5px] px-4 py-3.5 text-sm", NOTE[tone])}>
    {i && <Icon name={i} className="mt-0.5" />}<div className="flex min-w-0 flex-1 flex-col items-start gap-2">{children}</div>
  </div>
);

/** One quiet line that says where words go. */
export const Fact = ({ icon: i, spin, children }: { icon: IconName; spin?: boolean; children: ReactNode }) => (
  <p className="flex items-start gap-2 text-sm text-muted"><Icon name={i} className={cx("mt-0.5 text-ink", spin && "animate-spin")} /><span>{children}</span></p>
);

export const Small = ({ className, ...rest }: ComponentProps<"p">) => <p className={cx("max-w-[62ch] text-sm text-muted", className)} {...rest} />;
export const Row = ({ className, ...rest }: ComponentProps<"div">) => <div className={cx("flex flex-wrap items-center gap-2", className)} {...rest} />;
export const Field = "w-full rounded-control border-[1.5px] border-edge bg-surface px-4 py-3 text-ink focus:border-accent";

export function Title({ children, lede }: { children: ReactNode; lede?: ReactNode }) {
  return <div className="flex flex-col gap-2"><h1 tabIndex={-1}>{children}</h1>{lede && <p className="max-w-[60ch] text-lg text-muted">{lede}</p>}</div>;
}

export function H2({ id, icon: i, weight, children }: { id?: string; icon?: IconName; weight?: IconWeight; children: ReactNode }) {
  return <h2 id={id} className="flex items-center gap-2">{i && <Icon name={i} weight={weight} className="text-accent" />}<span>{children}</span></h2>;
}

/** Sticky at the bottom of a phone screen, in the flow on larger ones. */
export const ActionBar = ({ children }: { children: ReactNode }) => <div className="actionbar">{children}</div>;

/** A setting that is on or off. */
export function Switch({ act: name, on, icon: i, label, children }: { act: string; on: boolean; icon?: IconName; label: string; children?: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={on} data-act={name} onClick={() => void act(name)} className="switch flex w-full cursor-pointer items-center gap-3 rounded-control px-3 py-3 text-left hover:bg-sunk">
      {i && <Icon name={i} className="text-accent" />}
      <span className="flex min-w-0 flex-1 flex-col"><b>{label}</b>{children && <span className="text-sm text-muted">{children}</span>}</span>
      <span aria-hidden="true" className="w-7 text-right text-sm font-bold text-muted">{on ? "On" : "Off"}</span>
      <span aria-hidden="true" className="track"><i /></span>
    </button>
  );
}

/** One choice out of a few, as chips. */
export function Options<T extends string>({ label, act: name, value, options }: { label: string; act: string; value: T | undefined; options: readonly { v: T; label: ReactNode }[] }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => <Button key={o.v} act={name} v={o.v} tone="chip" pressed={value === o.v}>{o.label}</Button>)}
    </div>
  );
}
