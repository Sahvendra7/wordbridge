"use client";
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ComponentType } from "react";
import { domAnimation, LazyMotion, MotionConfig } from "motion/react";
import * as m from "motion/react-m";
import { act, cloudMode, getVersion, isOnline, s, setPrompts, start, subscribe, TITLES, type Screen } from "../store.ts";
import { Button, cx, Icon, Pill, type IconName } from "./kit.tsx";
import { Logo } from "./logo.tsx";
import { Demo } from "./demo.tsx";
import { Describe, Guesses, Home, PhraseSend, Send } from "./find.tsx";
import { Evaluation, Settings } from "./settings.tsx";
import { PartnerDisplay } from "./shared.tsx";
import { Board, Emergency, MyCard, Partner } from "./talk.tsx";
import { MessageSend, Practice, PracticeSummary, Words, WriteMessage } from "./words.tsx";

const SCREENS: Record<Screen, ComponentType> = {
  home: Home, describe: Describe, tiles: Guesses, send: Send, "phrase-send": PhraseSend,
  message: WriteMessage, "message-send": MessageSend, practice: Practice, summary: PracticeSummary, words: Words,
  board: Board, partner: Partner, card: MyCard, emergency: Emergency,
  settings: Settings, eval: Evaluation, demo: Demo,
};
/** On a wide screen, away from Home, the same tools with the same names are one tap away. */
const NAV: [string, string][] = [["message", "Write a message"], ["practice", "Practise my words"], ["board", "Pictures"], ["partner", "Talk with me"], ["card", "My card"], ["emergency", "Emergency ID"]];

function Header() {
  const mode = cloudMode(), online = isOnline(), device = s.model === "ready" && mode !== "always";
  const icon: IconName = !online ? "offline" : device ? "device" : mode === "never" ? "cloudOff" : "cloud";
  const status = !online ? "Offline" : device ? "On device" : `Cloud: ${mode === "always" ? "Always" : mode === "ask" ? "Ask" : "Never"}`;
  return (
    <header className={cx("bar sticky top-0 z-20 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]", s.screen === "home" && "-mb-24")}>
      <div className="capsule mx-auto flex min-h-15 max-w-6xl flex-wrap items-center gap-2 rounded-[30px] py-1.5 pr-2 pl-2">
        <Button act="home" tone="bare" size="none" className="brand min-h-13 rounded-full px-2 text-lg font-extrabold! sm:px-3 tracking-tight"><Logo />Wordbridge</Button>
        {s.screen !== "home" && (
          <nav aria-label="Tools" className="mx-auto hidden xl:block"><ul className="flex">{NAV.map(([name, label]) => {
            const here = s.screen.startsWith(name);
            return <li key={name}><button type="button" data-nav={name} aria-current={here ? "page" : undefined} onClick={() => void act(name)} className={cx("min-h-13 cursor-pointer rounded-full px-3 text-sm font-semibold", here ? "bg-accent text-on-accent" : name === "emergency" ? "text-danger hover:bg-danger-soft" : "text-muted hover:bg-sunk hover:text-ink")}>{label}</button></li>;
          })}</ul></nav>
        )}
        <div className="ml-auto">
          {s.screen !== "settings" && s.screen !== "eval"
            ? <Button act="settings" tone="bare" size="none" className="min-h-13 rounded-full bg-sunk px-3 text-sm sm:px-4 enabled:hover:bg-accent-soft"><span className="sr-only">Settings: </span><Icon name={icon} className="max-sm:hidden!" />{status}<Icon name="settings" /></Button>
            : !online && <Pill tone="warn" icon="offline">Offline</Pill>}
        </div>
      </div>
    </header>
  );
}

export default function App({ tpl, messageTpl }: { tpl: string; messageTpl: string }) {
  setPrompts(tpl, messageTpl);
  useSyncExternalStore(subscribe, getVersion);
  useEffect(start, []);

  // A new screen, or the next practice card, starts at the top with its heading read out.
  const seen = useRef<string>(undefined);
  const card = s.practice?.at, words = s.practice?.words;
  useLayoutEffect(() => {
    document.title = s.screen === "home" ? "Wordbridge" : `${TITLES[s.screen]} | Wordbridge`;
    const here = `${s.screen} ${card} ${words?.join()}`, opening = seen.current === undefined;
    if (opening || seen.current === here) { seen.current = here; return; }
    seen.current = here;
    window.scrollTo(0, 0);
    document.querySelector<HTMLElement>("main h1")?.focus({ preventScroll: true });
  }, [s.screen, card, words]);

  const View = SCREENS[s.screen];
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <Header />
        <main id="app" tabIndex={-1} data-screen={s.screen}>
          <m.div key={s.screen} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }} className={cx(s.screen !== "home" && "wrap flex flex-col gap-6 pt-8 pb-10")}>
            <View />
          </m.div>
        </main>
        <PartnerDisplay />
        <div id="live" className="sr-only" aria-live="polite" />
      </MotionConfig>
    </LazyMotion>
  );
}
