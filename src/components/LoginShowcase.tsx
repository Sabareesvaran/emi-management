"use client";
/* Login page background: full-screen photo scenes that change on their own with a slow zoom and cross-fade,
   each with a headline and a short description. The progress bars under the text show the time left on a slide
   and jump to one when clicked; hovering the text pauses the show. Styling only.
   Photos: Pexels (free licence), stored in /public/login. */
import { useState } from "react";
import { cx } from "@/lib/utils";

interface Scene { img: string; pos?: string; title: string; text: string; points: string[] }

const SCENES: Scene[] = [
  { img: "/login/appliances.jpg", title: "Easy EMIs on home appliances",
    text: "Fridges, washing machines, TVs and more on simple weekly or monthly plans.",
    points: ["Flexible EMI plans", "Product catalogue", "Clear schedules"] },
  { img: "/login/family.jpg", pos: "center 30%", title: "Bring home what your family needs",
    text: "Customers take the product home today and pay in small instalments, with a clear schedule from day one.",
    points: ["Customer registration", "EMI accounts", "Full payment history"] },
  { img: "/login/collection.jpg", pos: "center 28%", title: "Collection made simple, area by area",
    text: "Agents see today's customers, collect at the doorstep or the counter and give a receipt on the spot. Overdue follow-ups never slip.",
    points: ["Day-wise collection lists", "Instant receipts", "Overdue reminders"] },
  { img: "/login/reports.jpg", title: "Reports and full control",
    text: "Daily, weekly and monthly collection reports, agent performance and role-based access for every user.",
    points: ["Live dashboards", "Excel and print", "Roles and permissions"] },
];
const SLIDE_MS = 7000;
const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";

export function LoginScenes() {
  const [i, setI] = useState(0);
  const [prev, setPrev] = useState(-1);
  const [paused, setPaused] = useState(false);
  const go = (n: number) => { if (n !== i) { setPrev(i); setI(n); } };
  const s = SCENES[i];

  return (
    <>
      {/* photos: the active one zooms out slowly; the previous one keeps its zoom while it fades away */}
      <div aria-hidden className="absolute inset-0 overflow-hidden bg-[#141a3a]">
        {SCENES.map((sc, k) => (
          <div key={k} className={cx("absolute inset-0 transition-opacity duration-[1400ms] ease-out", k === i ? "opacity-100" : "opacity-0")}>
            <div className={cx("absolute inset-0 bg-cover", (k === i || k === prev) && "scene-zoom")}
              style={{ backgroundImage: `url(${BASE}${sc.img})`, backgroundPosition: sc.pos || "center" }} />
          </div>
        ))}
        {/* shade so the text and the card stay readable on any photo */}
        <div className="absolute inset-0 bg-[#10162f]/40" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgb(16_22_47/0.35),transparent_65%)]" />
        <div className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-[#10162f]/90 via-[#10162f]/40 to-transparent" />
      </div>

      {/* headline of the current scene */}
      <div className="absolute inset-x-0 bottom-0 z-0 flex items-end justify-center gap-10 px-6 pb-5 text-white lg:z-10 lg:justify-between lg:px-12 lg:pb-10"
        onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} aria-live="polite">
        <div key={i} className="scene-text hidden max-w-[620px] lg:block">
          <h1 className="text-[30px] font-extrabold leading-tight tracking-tight drop-shadow-[0_2px_12px_rgb(0_0_0/0.35)] xl:text-[34px]">{s.title}</h1>
          <p className="mt-2 max-w-[60ch] text-[15px] leading-relaxed text-white/80">{s.text}</p>
        </div>
        {/* progress: the active bar fills over the slide's time, then the next scene starts */}
        <div className="flex shrink-0 gap-2">
          {SCENES.map((sc, k) => (
            <button key={k} type="button" onClick={() => go(k)} aria-label={`Show: ${sc.title}`}
              className="group h-6 w-14 py-2.5">
              <span className="block h-1 overflow-hidden rounded-full bg-white/25 transition group-hover:bg-white/40">
                <span key={k === i ? `on-${i}` : k} className={cx("block h-full rounded-full bg-white", k < i && "w-full", k > i && "w-0", k === i && "scene-progress")}
                  style={k === i ? { animationDuration: `${SLIDE_MS}ms`, animationPlayState: paused ? "paused" : "running" } : undefined}
                  onAnimationEnd={k === i ? () => go((i + 1) % SCENES.length) : undefined} />
              </span>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
