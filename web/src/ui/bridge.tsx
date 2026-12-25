"use client";
import { useEffect, useId, useRef, useState } from "react";
import * as m from "motion/react-m";
import { useReducedMotion } from "motion/react";
import { deck, type Plank } from "../bridge.ts";
import { cx } from "./kit.tsx";

type Props = {
  planks: Plank[];
  /** The middle plank is longer and shows this word once it is found. */
  word?: string;
  /** Planks light up in turn while an answer is on its way. */
  waiting?: boolean;
  /** Home: water and hills that run to the edges of the screen. */
  scene?: boolean;
  className?: string;
};

const FAR = 3000;

/** Decoration only: the text beside it always says the same thing. */
export function Bridge({ planks, word, waiting, scene, className }: Props) {
  const still = useReducedMotion();
  const id = useId();
  const seen = useRef(false);
  useEffect(() => { seen.current = true; }, []);
  const middle = word === undefined ? -1 : (planks.length - 1) / 2;
  const { planks: parts, joints, beam } = deck(planks.length, middle);
  const posts = joints.map((j) => ({ x: j.x, top: j.y - 36, foot: j.y - 6 }));
  const rope = posts.slice(1).map((p, i) => {
    const q = posts[i];
    return `M${q.x} ${q.top + 3}Q${(q.x + p.x) / 2} ${(q.top + p.top) / 2 + 11} ${p.x} ${p.top + 3}`;
  }).join("");
  // Fits the word on its plank; a longer one still gets the plank, and the text beside the picture says it.
  const size = word ? Math.min(19, (parts[middle].width - 12) / (word.length * 0.56)) : 0;

  return (
    <svg className={cx("bridge", scene && "scene", className)} viewBox={scene ? "0 0 480 178" : "0 24 480 134"} aria-hidden="true" focusable="false">
      {scene && (
        <>
          <path className="hill-far" d={`M-${FAR} 104C-900 60-500 70-260 92S20 62 130 88 330 62 420 84 700 52 900 78 1500 60 ${FAR} 100V178H-${FAR}Z`} />
          <path className="hill-near" d={`M-${FAR} 128C-700 96-300 118-120 104S90 122 240 118 420 104 560 108 900 92 ${FAR} 126V178H-${FAR}Z`} />
          <rect className="water" x={-FAR} y="140" width={FAR * 2 + 480} height="60" />
          <path className="ripple" d="M96 153h46M168 164h78M286 152h34M338 165h58M-150 158h70M-330 150h52M560 160h74M740 151h50" />
        </>
      )}
      <path className="bank" d={scene ? `M-${FAR} 109H42q12 0 14 12l8 79H-${FAR}Z` : "M0 109H42q12 0 14 12l4 37H0Z"} />
      <path className="bank" d={scene ? `M${FAR} 109H438q-12 0-14 12l-8 79H${FAR}Z` : "M480 109H438q-12 0-14 12l-4 37H480Z"} />
      <path className="beam" d={beam} />
      <path className="rope" d={rope} />
      {posts.map((p, i) => <path key={i} className="post" d={`M${p.x} ${p.foot}V${p.top}`} />)}
      {parts.map((p, i) => {
        const state = planks[i];
        const lands = state !== "gap" && (seen.current || (scene && i === middle));
        return (
          <m.g
            key={`${i}-${state}`}
            initial={lands ? { y: -44, opacity: 0 } : false}
            animate={waiting && !still ? { opacity: [0.25, 1, 1, 0.25] } : { y: 0, opacity: 1 }}
            transition={waiting ? { duration: 2.6, times: [0, 0.35, 0.7, 1], delay: i * 0.26, repeat: Infinity } : { type: "spring", stiffness: 210, damping: 21, delay: seen.current ? 0 : 0.25 }}
          >
            {state === "helped" && <path className="prop" d={`M${p.x - 15} ${p.y + 12}L${p.x} ${p.y + 34}L${p.x + 15} ${p.y + 12}`} />}
            <path className={`plank ${state}`} d={p.outline} />
            {state !== "gap" && i !== middle && <path className="grain" d={p.line} />}
            {state === "said" && i === middle && word && (
              <>
                <path id={id} d={p.line} fill="none" />
                <text className="plank-word" fontSize={size} dy={size * 0.34}><textPath href={`#${id}`} startOffset="50%" textAnchor="middle">{word}</textPath></text>
              </>
            )}
          </m.g>
        );
      })}
    </svg>
  );
}
