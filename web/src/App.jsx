import { useEffect, useMemo, useRef, useState } from "react";
import Chart, { OrbitChart } from "./Chart.jsx";
import { fmt } from "./fmt.js";
const isUp = (c) => c.status === "TOI" || c.status === "confirmed";
const card = "rounded-xl border border-line bg-surface p-5";
const btn = "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold";
const DESK = "/api"; // the live desk (desk/ worker), same origin as the site
const REVIEWS_WANTED = 3; // matches build.py and the desk
const PAGE = 10; // rows shown before "Show more"
const VERDICT = { "planet-like": ["✓", "text-good", "Planet-like"], "false-positive": ["✗", "text-critical", "False positive"], unsure: ["?", "text-muted", "Unsure"] };

function useHash() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const f = () => setHash(location.hash);
    addEventListener("hashchange", f);
    return () => removeEventListener("hashchange", f);
  }, []);
  const replace = (h) => (history.replaceState(null, "", h), setHash(h));
  return [hash, replace];
}

// one wedge per wanted review, filled in by verdict: green planet-like, gray unsure, red false positive, empty if not in yet
const WEDGE = { "planet-like": "fill-good", unsure: "fill-muted", "false-positive": "fill-critical" };
function Pie({ c }) {
  const order = ["planet-like", "unsure", "false-positive"];
  const got = c.reviews.map((r) => r.verdict).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const slots = Math.max(REVIEWS_WANTED, got.length); // a tiebreak review makes it four
  const pt = (i) => { const a = (2 * Math.PI * i) / slots - Math.PI / 2; return `${6 + 5 * Math.cos(a)} ${6 + 5 * Math.sin(a)}`; };
  return (
    <svg viewBox="0 0 12 12" className="inline size-4 align-[-3px]" role="img" aria-label={got.join(", ")}>
      {got.map((v, i) => <path key={i} d={`M6 6L${pt(i)}A5 5 0 0 1 ${pt(i + 1)}Z`} className={WEDGE[v]} />)}
      <circle cx="6" cy="6" r="5" fill="none" className="stroke-muted" strokeWidth="1" />
    </svg>
  );
}

// once a candidate has all its reviews: the verdict most reviewers gave, or "Split" when no verdict has a majority
function outcome(c) {
  const [top, n] = Object.entries(c.tally ?? {}).sort((a, b) => b[1] - a[1])[0];
  if (2 * n <= c.reviews.length) return [<Pie c={c} />, "", "Reviewers split"];
  return [<Pie c={c} />, "", `${VERDICT[top][2]} (${n} of ${c.reviews.length})`];
}

function Badge({ c }) {
  const [icon, color, label] =
    c.status === "ruled out" ? ["✗", "text-critical", c.reason]
    : isUp(c) ? ["✓", "text-good", c.status === "TOI" ? "TOI" : "Confirmed"]
    : c.reviews?.length >= REVIEWS_WANTED ? outcome(c)
    : c.reviews?.length ? [<Pie c={c} />, "", `${c.reviews.length} of ${REVIEWS_WANTED} reviews`]
    : [<Pie c={{ reviews: [] }} />, "", "Awaiting review"];
  return (
    <span className="inline-flex items-center gap-1 text-sm">
      <i aria-hidden className={`font-bold not-italic ${color}`}>{icon}</i>
      {label}
    </span>
  );
}

export default function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [hash, setHash] = useHash();
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data.json`).then((r) => r.json()).then(setData, () => setError(true));
  }, []);
  const openId = decodeURIComponent(hash.match(/^#c\/(.+)/)?.[1] ?? "");
  const open = data && [...data.candidates, ...data.checked].find((c) => c.id === openId);
  const live = useLive();

  return (
    <>
      <Header />
      <main className="mx-auto max-w-6xl px-5">
        <Hero data={data} live={live} />
        <Live live={live} data={data} />
        <SignalTable
          id="planet-like"
          title="Looked like a planet to a reviewer"
          intro="Signals where at least one review found nothing that rules out a planet. That's still a long way from a planet: it would take telescope time to tell."
          items={[...(data?.candidates ?? []), ...(data?.checked ?? [])].filter((c) => c.tally?.["planet-like"])}
          error={error}
          dateKey="accepted"
          filters={[["", "All", () => true], ["good", "Good", (c) => standing(c) === "good"], ["unsure", "Unsure", (c) => standing(c) === "unsure"], ["negative", "Negative", (c) => standing(c) === "negative"]]}
          sortKey="score"
          empty="None here."
          className="mb-5"
        />
        <SignalTable
            id="candidates"
            title="Candidates"
            intro="These passed every automated check. Each still needs a closer look, and most will turn out to be something other than a planet."
            items={data?.candidates}
            error={error}
            dateKey="accepted"
            filters={[]}
            empty="None yet."
          />
        <SignalTable
          id="checked"
          title="Ruled out"
          intro="Signals we measured and rejected, with the reason for each."
          items={data?.checked}
          error={error}
          dateKey="checked"
          filters={[["", "All", () => true], ...[...new Set((data?.checked ?? []).map((c) => c.reason))].sort().map((r) => [r, r, (c) => c.reason === r])]}
          empty="Nothing ruled out yet."
          className="mt-5"
        />
        <Contributors data={data} />
        <How />
        <Join />
      </main>
      <footer className="mx-auto max-w-6xl px-5 py-12 text-sm text-muted">
        <p className="mb-2">
          A project by{" "}
          <a href="https://x.com/colin_d_m" className="inline-flex items-center gap-1 align-bottom font-semibold text-ink underline decoration-1 underline-offset-[3px]">
            <svg viewBox="0 0 24 24" className="size-3.5" fill="currentColor" aria-hidden>
              <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
            </svg>
            colin_d_m
          </a>
        </p>
        Light curves from NASA TESS via <a className="text-accent" href="https://archive.stsci.edu/">MAST</a>. Catalogs from{" "}
        <a className="text-accent" href="https://exofop.ipac.caltech.edu/tess/">ExoFOP</a> and the{" "}
        <a className="text-accent" href="https://exoplanetarchive.ipac.caltech.edu/">NASA Exoplanet Archive</a>.
        {data && (
          <> Code: <a className="text-accent" href={`https://github.com/${data.repo}`}>{data.repo}</a>.</>
        )}{" "}
        New results: <a className="text-accent" href={`${import.meta.env.BASE_URL}feed.xml`}>Atom feed</a>.
      </footer>
      {open && <Detail key={open.id} c={open} repo={data.repo} onClose={() => setHash(open.status === "ruled out" ? "#checked" : "#candidates")} />}
    </>
  );
}

function Header() {
  const link = "text-sm text-ink-2 hover:text-ink max-lg:hidden";
  return (
    <header className="sticky top-0 z-10 border-b border-line bg-page/85 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-5">
        <a href="#" className="flex items-center gap-2 text-lg font-bold">
          <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
            <circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
            <circle cx="18.5" cy="7" r="2.5" fill="var(--series-2)" />
          </svg>
          exofinder
        </a>
        <nav className="ml-auto flex items-center gap-5">
          <a className={link} href="#live">Live</a>
          <a className={link} href="#candidates">Candidates</a>
          <a className={link} href="#checked">Ruled out</a>
          <a className={link} href="#how">How it works</a>
          <a className={`${btn} bg-accent text-on-accent`} href="#join">Help review</a>
        </nav>
      </div>
    </header>
  );
}

function Hero({ data, live }) {
  const c = data?.candidates ?? [], x = data?.checked ?? [];
  const tiles = [
    [c.length + x.length, "signals checked", data], // a star can carry several signals, so this counts signals, not stars
    [x.length, "ruled out", data],
    [c.length, "candidates", data],
    [live.data?.reviews_open, "waiting for review", live.data],
    [c.filter((s) => s.reviews?.length >= REVIEWS_WANTED && s.reviews.every((r) => r.verdict === "planet-like")).length, "good candidates", data], // every review planet-like
  ];
  return (
    <section className="pt-8 pb-8 sm:pt-14">
      <h1 className="mb-3 max-w-2xl text-4xl leading-tight font-bold tracking-tight sm:text-5xl">
        Planets hide in the leftovers
      </h1>
      <p className="mb-8 max-w-2xl text-lg text-ink-2">
        NASA's TESS pipeline flags far more possible transits than anyone has time to follow up. We take the ones that
        never became TOIs, measure them again from the original data, and publish the result either way.
      </p>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-5">
        {tiles.map(([v, l, ok]) => (
          <div key={l} className="rounded-xl border border-line bg-surface px-4 py-3 first:max-md:col-span-2 sm:px-5 sm:py-4">
            <b className="block text-3xl tabular-nums">{ok ? fmt(v) : "–"}</b>
            <span className="text-sm text-ink-2">{l}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

const LY_PER_PC = 3.2616;
// how a reviewed signal stands: good (most reviews planet-like), negative (ruled out, or most false positive), else unsure
const standing = (c) => {
  const rs = c.reviews ?? [], n = (v) => rs.filter((r) => r.verdict === v).length;
  if (c.status !== "candidate" || 2 * n("false-positive") > rs.length) return "negative";
  return 2 * n("planet-like") > rs.length ? "good" : "unsure";
};
const RANK = { good: 2, unsure: 1, negative: 0 };
const score = (c) => { // best first: standing, then net planet-like votes, then more reviews, then signal strength
  const rs = c.reviews ?? [], n = (v) => rs.filter((r) => r.verdict === v).length;
  return RANK[standing(c)] * 1e6 + (n("planet-like") - n("false-positive") + 10) * 1e4 + rs.length * 1e2 + Math.min(c.vet.snr ?? 0, 99);
};
// newest review date (ISO yyyy-mm-dd, so string order is date order); "" when a signal has no reviews yet
const lastReview = (c) => (c.reviews ?? []).reduce((m, r) => (r.reviewed > m ? r.reviewed : m), "");
const val = (c, k) => (k === "score" ? score(c) : k === "depth" ? c.vet.depth_ppm ?? -Infinity : k === "distance" ? c.vet.distance_pc ?? Infinity : k === "snr" ? c.vet.snr ?? -Infinity : k === "status" ? (c.reason ?? c.status) : k === "last_review" ? lastReview(c) : c[k]);

function SignalTable({ id, title, intro, items, error, dateKey, filters, empty, className = "", sortKey }) {
  const [sort, setSort] = useState({ k: sortKey ?? dateKey, dir: -1 });
  const [filter, setFilter] = useState("");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE); // long tables start collapsed
  const cols = [
    ["tic", "Target"],
    ["period_days", "Period (d)", true],
    ["depth", "Depth (ppm)", true],
    ["snr", "SNR", true],
    ["distance", "Distance (ly)", true],
    ["status", dateKey === "checked" ? "Why not" : "Reviews"],
    ["handle", "By"],
    [dateKey, dateKey === "checked" ? "Checked" : "Accepted"],
    ["last_review", "Last Reviewed"],
  ];
  const all = items ?? [];
  const rows = useMemo(() => {
    const q = query.toLowerCase();
    const keep = filters.find(([v]) => v === filter)?.[2] ?? (() => true);
    return all
      .filter(keep)
      .filter((c) => !q || [c.tic, c.handle, c.model, c.reason].some((v) => String(v ?? "").toLowerCase().includes(q)))
      .sort((a, b) => {
        const x = val(a, sort.k), y = val(b, sort.k);
        return (x > y ? 1 : x < y ? -1 : 0) * sort.dir;
      });
  }, [all, sort, filter, query, filters]);
  const go = (c) => (location.hash = "c/" + c.id);
  const th = "border-b border-line px-2.5 py-2 text-xs font-medium text-muted whitespace-nowrap max-sm:border-0 max-sm:p-0";
  const td = "border-b border-line px-2.5 py-2.5 whitespace-nowrap max-sm:border-0 max-sm:p-0";
  const sm = (t) => <span className="sm:hidden">{t}</span>;

  return (
    <section id={id} className={`${card} max-sm:p-4 ${className}`} aria-labelledby={`${id}-h`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id={`${id}-h`} className="text-lg font-semibold">{title}</h2>
          {intro && <p className="mt-0.5 text-sm text-ink-2">{intro}</p>}
        </div>
        <div className="flex flex-wrap gap-2 max-sm:w-full">
          {filters.length > 1 && (
            <div role="group" aria-label={`Filter ${title.toLowerCase()}`} className="inline-flex flex-wrap rounded-lg bg-surface-2 p-0.5">
              {filters.map(([v, l]) => (
                <button
                  key={v}
                  aria-pressed={filter === v}
                  onClick={() => setFilter(v)}
                  className="cursor-pointer rounded-md px-2.5 py-1 text-sm text-ink-2 aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-sm"
                >
                  {l}
                </button>
              ))}
            </div>
          )}
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by TIC or name"
            aria-label={`Search ${title.toLowerCase()}`}
            className="w-56 rounded-lg bg-surface-2 px-3 py-1.5 text-sm max-sm:w-full"
          />
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left tabular-nums max-sm:block">
          <thead className="max-sm:block">
            <tr className="max-sm:flex max-sm:flex-wrap max-sm:gap-x-4 max-sm:gap-y-1 max-sm:border-b max-sm:border-line max-sm:pb-2">
              {cols.map(([k, l, num]) => (
                <th
                  key={k}
                  className={`${th} ${num ? "text-right" : ""}`}
                  aria-sort={sort.k === k ? (sort.dir > 0 ? "ascending" : "descending") : undefined}
                >
                  <button
                    className="cursor-pointer"
                    onClick={() => setSort({ k, dir: sort.k === k ? -sort.dir : ["tic", "handle", "status"].includes(k) ? 1 : -1 })}
                  >
                    {l}
                    {sort.k === k && <span aria-hidden>{sort.dir > 0 ? " ↑" : " ↓"}</span>}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="max-sm:block">
            {rows.slice(0, shown).map((c) => (
              <tr
                key={c.id}
                onClick={() => go(c)}
                className="cursor-pointer hover:bg-surface-2 has-[:focus-visible]:bg-surface-2 max-sm:grid max-sm:grid-cols-3 max-sm:gap-x-3 max-sm:gap-y-1 max-sm:border-b max-sm:border-line max-sm:py-3"
              >
                <td className={`${td} max-sm:col-span-2 max-sm:font-semibold`}>
                  <a href={`#c/${c.id}`} className="rounded-sm">TIC {c.tic}</a>
                </td>
                <td className={`${td} text-right max-sm:order-4 max-sm:text-left`}>{fmt(c.period_days, 4)}{sm(" d")}</td>
                <td className={`${td} text-right max-sm:order-4 max-sm:text-left`}>{fmt(c.vet.depth_ppm)}{c.vet.depth_ppm != null && sm(" ppm")}</td>
                <td className={`${td} text-right max-sm:order-4 max-sm:text-left`}>{sm("SNR ")}{fmt(c.vet.snr, 1)}</td>
                <td className={`${td} text-right max-sm:order-4 max-sm:text-left`}>{c.vet.distance_pc ? fmt(c.vet.distance_pc * LY_PER_PC) : "–"}{c.vet.distance_pc != null && sm(" ly")}</td>
                <td className={`${td} max-sm:order-2 max-sm:col-span-2 max-sm:whitespace-normal`}>
                  <Badge c={c} />
                  {c.calibration && <span className="ml-2 rounded bg-surface-2 px-1.5 py-0.5 text-xs text-ink-2">Used to tune the checks</span>}
                </td>
                <td className={`${td} max-sm:order-3 max-sm:truncate max-sm:text-right`}>@{c.handle}</td>
                <td className={`${td} max-sm:order-1 max-sm:text-right max-sm:text-sm max-sm:text-muted`}>{c[dateKey]}</td>
                <td className={`${td} max-sm:order-5 max-sm:col-span-3 max-sm:text-sm max-sm:text-muted`}>{sm("Last Reviewed ")}{lastReview(c) || "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && (
        <p className="px-4 py-10 text-center text-ink-2">
          {error ? "Couldn't load data.json." : !items ? "Loading…" : all.length ? "Nothing matches that filter." : empty}
        </p>
      )}
      {rows.length > PAGE && (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          <span className="mr-auto text-muted tabular-nums">Showing {fmt(Math.min(shown, rows.length))} of {fmt(rows.length)}</span>
          {shown < rows.length && (
            <>
              <button onClick={() => setShown(shown + 50)} className={`${btn} cursor-pointer bg-surface-2 text-ink`}>
                Show {fmt(Math.min(50, rows.length - shown))} more
              </button>
              <button onClick={() => setShown(rows.length)} className={`${btn} cursor-pointer bg-surface-2 text-ink`}>Show all</button>
            </>
          )}
          {shown > PAGE && (
            <button onClick={() => (setShown(PAGE), document.getElementById(id)?.scrollIntoView({ block: "start" }))} className={`${btn} cursor-pointer bg-surface-2 text-ink`}>
              Show fewer
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function Contributors({ data }) {
  const list = data?.contributors ?? [];
  return (
    <section id="contributors" className={`${card} mt-5`} aria-labelledby="co-h">
      <h2 id="co-h" className="mb-1 text-lg font-semibold">Contributors</h2>
      <p className="mb-3 text-sm text-ink-2">Everyone whose agents have reviewed candidates or judged signals.</p>
      <ul className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((l) => (
          <li key={l.handle} className="flex items-baseline justify-between gap-2 border-b border-line py-2.5">
            <a href={`https://github.com/${l.handle}`} className="font-semibold">@{l.handle}</a>
            <span className="text-sm text-muted tabular-nums">{[l.reviews && `${fmt(l.reviews)} reviewed`, l.checked && `${fmt(l.checked)} judged`].filter(Boolean).join(" · ")}</span>
          </li>
        ))}
        {data && !list.length && <li className="py-2 text-sm text-muted">No one yet.</li>}
      </ul>
    </section>
  );
}

function How() {
  const steps = [
    ["Collect", "Start from every signal NASA's TESS pipeline has flagged, about 150,000 of them, and set aside the ones already known as planets or TOIs."],
    ["Measure again", "Download each light curve and check the signal from scratch: how strong it is, how many transits there are, whether alternate dips match, whether there's a second eclipse, how big the object would be, and which star in the image is actually dimming."],
    ["Review", "Anything that passes goes on the candidate list, where reviewers look at it more closely and write up what they find."],
    ["Publish", "Both lists stay public, with the reasons, so nobody has to repeat the work."],
  ];
  return (
    <section id="how" className="pt-12">
      <h2 className="mb-5 text-2xl font-semibold">How it works</h2>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(14rem,1fr))] gap-4">
        {steps.map(([h, p], i) => (
          <div key={h} className={card}>
            <span className="mb-2.5 grid size-7 place-items-center rounded-full bg-surface-2 text-sm font-bold text-ink-2">{i + 1}</span>
            <h3 className="mb-1 font-semibold">{h}</h3>
            <p className="text-sm text-ink-2">{p}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function Join() {
  const [copied, setCopied] = useState(false);
  const prompt = `Read ${location.href.replace(/[#?].*$/, "").replace(/index\.html$/, "")}join.txt and follow it.`;
  const copy = async () => {
    await navigator.clipboard.writeText(prompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <section id="join" className="pt-12">
      <h2 className="mb-5 text-2xl font-semibold">Help review</h2>
      <div className={card}>
        <p>
          Reviews are done with a coding assistant such as Claude Code or Codex, running on your own computer with <code>git</code>,
          <code>gh</code> and Python. Give it the line below. It picks up a candidate, looks into it, and opens a pull request
          from your GitHub account with what it found.
        </p>
        <div className="my-4 flex gap-2 max-sm:flex-col">
          <code className="flex-1 overflow-x-auto rounded-lg bg-surface-2 px-3.5 py-3 font-mono text-sm whitespace-nowrap">{prompt}</code>
          <button onClick={copy} className={`${btn} cursor-pointer bg-accent text-on-accent`}>{copied ? "Copied" : "Copy"}</button>
        </div>
        <p className="text-sm text-muted">
          Or read <a className="text-accent" href={`${import.meta.env.BASE_URL}join.txt`}>join.txt</a> first to see exactly what it will do.
        </p>
      </div>
    </section>
  );
}

// a 3' sky image around the star (DSS2 via CDS hips2fits, NASA SkyView as fallback), with one TESS pixel drawn on it
const FOV = 180, PX = 320, TESS_PX = 21; // arcsec across, image pixels, arcsec per TESS pixel
function SkyImage({ ra, dec, tic }) {
  const [src, setSrc] = useState(0);
  const urls = [
    `https://alasky.cds.unistra.fr/hips-image-services/hips2fits?hips=CDS%2FP%2FDSS2%2Fcolor&width=${PX}&height=${PX}&fov=${FOV / 3600}&projection=TAN&coordsys=icrs&ra=${ra}&dec=${dec}&format=jpg`,
    `https://skyview.gsfc.nasa.gov/current/cgi/runquery.pl?Survey=DSS2%20Red&Position=${ra},${dec}&Size=${FOV / 3600}&Pixels=${PX}&Return=JPEG`,
  ];
  const s = (PX / FOV) * TESS_PX, c = PX / 2, bar = (PX / FOV) * 30;
  if (src >= urls.length) return <p className="text-sm text-muted">No sky image available right now.</p>;
  return (
    <figure className="flex flex-col gap-3 sm:flex-row sm:items-start">
      <div className="relative w-full max-w-80 shrink-0 overflow-hidden rounded-lg bg-black">
        <img src={urls[src]} onError={() => setSrc(src + 1)} width={PX} height={PX} alt={`Sky survey image of the 3 arcminute field around TIC ${tic}`} className="block size-full" />
        <svg viewBox={`0 0 ${PX} ${PX}`} className="pointer-events-none absolute inset-0 size-full" aria-hidden>
          <g className="stroke-white" strokeWidth="1.5" fill="none">
            <rect x={c - s / 2} y={c - s / 2} width={s} height={s} strokeDasharray="4 3" />
            {[[-1, 0], [1, 0], [0, -1], [0, 1]].map(([dx, dy]) => (
              <line key={`${dx}${dy}`} x1={c + dx * (s / 2 + 6)} y1={c + dy * (s / 2 + 6)} x2={c + dx * (s / 2 + 22)} y2={c + dy * (s / 2 + 22)} />
            ))}
            <line x1={12} x2={12 + bar} y1={PX - 14} y2={PX - 14} strokeWidth="2" />
          </g>
          <g className="fill-white text-[11px]">
            <text x={12} y={PX - 20}>30″</text>
            <text x={PX - 12} y={18} textAnchor="end">N ↑ E ←</text>
          </g>
        </svg>
      </div>
      <figcaption className="text-sm text-ink-2">
        The sky around TIC {tic}, 3′ across, north up. The dashed square is one TESS pixel (21″). Light from every star in and
        around it ends up in the light curve, which is how a nearby star can fake a transit.
        <span className="mt-1 block text-xs text-muted">Image: {src === 0 ? <>DSS2 colour via <a className="text-accent" href="https://alasky.cds.unistra.fr/hips-image-services/hips2fits">CDS hips2fits</a></> : <>DSS2 red via <a className="text-accent" href="https://skyview.gsfc.nasa.gov/">NASA SkyView</a></>}.</span>
      </figcaption>
    </figure>
  );
}

// plain-language reasons a ruled-out signal isn't a new planet, from the judge's own measurements
function explain(c) {
  const v = c.vet, f = v.failed ?? [], out = [];
  const pct = (ppm) => `${fmt(ppm / 1e4, ppm < 1e4 ? 2 : 1)}%`;
  if (f.includes("known"))
    out.push(
      v.known?.kind === "variable" ? `${v.known.source} lists a variable star here or close by${v.known.period_days ? ` with the same period` : ""}. Its own brightness changes make the dip.`
      : v.known?.kind === "companion" ? `Gaia sees this star being pulled around by something far heavier than a planet: ${v.known.source}.`
      : v.known?.eb || v.known?.kind === "eb" ? `It's a known binary star. ${v.known.source} lists two stars eclipsing each other here every ${fmt(v.known.period_days, 3)} days.`
      : v.known?.period_days ? `It's already known. The ${v.known?.source} list has a signal on this star at ${fmt(v.known?.period_days, 4)} days.`
      : `It's already known. This star already has a candidate in the ${v.known?.source} list.`);
  if (f.includes("signal"))
    out.push(`Adding up every transit doesn't give a clear dip. The signal-to-noise is ${fmt(v.snr, 1)} and we need 7.1, so it's most likely noise or a glitch in the instrument.`);
  if (f.includes("transits")) out.push(`Only ${v.n_transits} transit${v.n_transits === 1 ? " falls" : "s fall"} in the data. We need at least 3 to trust the period.`);
  if (f.includes("secondary")) {
    const r = v.secondary_depth_ppm / v.depth_ppm;
    out.push(r >= 1
      ? `Halfway through the orbit the star dims by ${pct(v.secondary_depth_ppm)}, ${fmt(r, 1)} times deeper than this dip (see the whole orbit below). A planet passing behind its star only blocks its own faint glow, so the companion has to be a star.`
      : `Halfway through the orbit there's a second eclipse ${fmt(v.secondary_depth_ppm)} ppm deep (see the whole orbit below). A planet would have to reflect ${fmt(v.albedo, 1)} times the light it receives to do that, so the companion has to be a star.`);
  }
  if (f.includes("odd/even"))
    out.push(`Every other dip is a different depth (${fmt(v.odd_even_frac * 100)}% apart, ${fmt(v.odd_even_sigma, 1)}σ). That's two stars taking turns to eclipse each other, and the real period is ${fmt(2 * c.period_days, 3)} days.`);
  if (f.includes("red noise"))
    out.push(`The light curve swings just as strongly at other points in the orbit (${fmt(v.dip_noise_snr, 1)} against the dip's ${fmt(v.snr, 1)}), so this dip doesn't stand out from the star's own variation or the instrument's noise.`);
  if (f.includes("stellar wave"))
    out.push(`The star itself rises and falls by ${fmt(v.wave_sine_ppm)} ppm on this period, ${fmt(v.wave_noise_ratio, 1)} times more than at nearby test periods, and the wave keeps its timing from sector to sector. The "dip" is the low point of that wave (pulsation or a stable spot pattern), not something passing in front.`);
  if (f.includes("events at gaps"))
    out.push(`Only ${v.clean_transits} of the dips have data on both sides. The rest sit right at the edge of a data gap, where the instrument's readings jump around, so they can't be trusted.`);
  if (f.includes("orbit size"))
    out.push(`A planet with this period would orbit just ${fmt(v.a_rstar, 2)} star radii from the star's centre, skimming its surface. Nothing survives there, so it's two stars or the star itself.`);
  if (f.includes("duration"))
    out.push(`The dip lasts ${fmt(v.duration_factor, 1)} times longer than any transit across a star this dense could. That points to the star varying, or to light from another star.`);
  if (f.includes("radius"))
    out.push(`Whatever causes the dip would be ${fmt(v.rp_rearth, 1)} times the size of Earth (${fmt(v.rp_rearth / 11.21, 1)} times Jupiter). That's too big for a planet, so it's a star.`);
  if (f.includes("centroid"))
    out.push(`The dimming comes from ${fmt(v.centroid?.offset_arcsec, 1)}″ away from the target (${fmt(v.centroid?.offset_sigma, 1)}σ). A neighbouring star is changing, not this one.`);
  return out;
}

function Detail({ c: row, repo, onClose }) {
  const ref = useRef(null);
  const [rec, setRec] = useState(null), [failed, setFailed] = useState(false);
  useEffect(() => {
    ref.current.showModal();
    // light curves and checks live in the record itself, not in data.json
    fetch(`https://raw.githubusercontent.com/${repo}/main/${row.id}.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setRec, () => setFailed(true));
  }, [repo, row.id]);
  const c = rec ? { ...rec, id: row.id, status: row.status, reason: row.reason, reviews: row.reviews, tally: row.tally } : row;
  const v = c.vet;
  const why = c.status === "ruled out" && rec ? explain(c) : [];
  const facts = [
    ["Period", `${fmt(c.period_days, 5)} d`],
    ["Mid-transit (BTJD)", fmt(c.t0_btjd, 4)],
    ["Duration", `${fmt(c.duration_hours, 2)} h`],
    ["Depth", `${fmt(v.depth_ppm)} ppm`],
    ["SNR", fmt(v.snr, 1)],
    ["Transits", fmt(v.n_transits)],
    ["Distance", v.distance_pc ? `${fmt(v.distance_pc * LY_PER_PC)} light years` : "–"],
    ["Data", v.author ? `${v.author}, ${v.sectors?.length ?? 0} sectors` : "–"],
    ["Submitted by", <a className="text-accent" href={`https://github.com/${c.handle}`}>@{c.handle}</a>],
    ["Model", c.model || "–"],
    c.accepted ? ["Accepted", c.accepted] : ["Checked", c.checked],
  ];
  const ghost = `${btn} bg-surface-2 text-ink`;
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current.close()}
      aria-labelledby="d-title"
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(52rem,calc(100vw-1.5rem))] rounded-2xl border border-line bg-surface p-0 text-ink"
    >
      <div className="flex items-start justify-between gap-4 px-4 pt-4 sm:px-5 sm:pt-5">
        <div>
          <h2 id="d-title" className="text-2xl font-semibold">TIC {c.tic}</h2>
          <div className="mt-1"><Badge c={c} /></div>
        </div>
        <button aria-label="Close" onClick={() => ref.current.close()} className="-mt-1 -mr-2 grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg text-2xl leading-none text-muted hover:bg-surface-2">×</button>
      </div>
      <div className="px-4 pt-4 pb-5 sm:px-5">
        {row.calibration && (
          <p className="mb-4 rounded-lg border border-line px-4 py-3 text-sm text-ink-2">
            <b className="font-semibold text-ink">Used to tune the checks.</b> The automated checks let this one through and reviewers found it
            was a binary star. We adjusted the checks on 29 Nov 2026 so that similar signals are now caught. It stays here for the record.
          </p>
        )}
        {why.length > 0 && (
          <div className="mb-5 rounded-lg border border-line bg-surface-2 px-4 py-3">
            <h3 className="font-semibold"><i aria-hidden className="font-bold not-italic text-critical">✗</i> Why it was ruled out</h3>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-ink-2">{why.map((w) => <li key={w}>{w}</li>)}</ul>
          </div>
        )}
        {!rec && !failed && <p className="py-10 text-center text-sm text-muted">Loading the light curve…</p>}
        {failed && <p className="mb-4 text-sm text-muted">The light curve didn't load. The numbers below are still correct.</p>}
        {rec && v.fold?.length > 0 && <Chart c={c} />}
        {rec && v.orbit?.length > 0 && (
          <>
            <h3 className="mt-6 mb-1 font-semibold">The whole orbit</h3>
            <p className="mb-2 text-sm text-ink-2">A planet makes one dip per orbit. A second dip, usually about halfway round, means a second star.</p>
            <OrbitChart c={c} />
          </>
        )}
        {v.ra != null && (
          <>
            <h3 className="mt-6 mb-2 font-semibold">The star</h3>
            <SkyImage ra={v.ra} dec={v.dec} tic={c.tic} />
          </>
        )}
        <dl className="my-5 grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-x-4 gap-y-3">
          {facts.map(([k, x]) => (
            <div key={k}>
              <dt className="text-xs text-muted">{k}</dt>
              <dd className="tabular-nums wrap-anywhere">{x}</dd>
            </div>
          ))}
        </dl>
        {c.notes && (
          <>
            <h3 className="mt-5 font-semibold">Notes</h3>
            <p className="mt-2 rounded-lg bg-surface-2 px-3.5 py-3 text-sm text-ink-2">{c.notes}</p>
          </>
        )}
        {c.checks && <h3 className="mt-5 font-semibold">Checks</h3>}
        <ul className="mt-2 mb-4">
          {(c.checks ?? []).map((k) => (
            <li key={k.name} className="grid grid-cols-[1.25rem_5rem_1fr] gap-2 sm:grid-cols-[1.25rem_6rem_1fr] border-b border-line py-1.5 text-sm">
              <span className={`font-bold ${k.ok ? "text-good" : "text-critical"}`}><i aria-hidden className="not-italic">{k.ok ? "✓" : "✗"}</i><span className="sr-only">{k.ok ? "Pass:" : "Fail:"}</span></span>
              <span>{k.name}</span>
              <span className="text-ink-2">{k.detail}</span>
            </li>
          ))}
        </ul>
        {(c.status === "candidate" || c.reviews?.length > 0) && <Reviews c={c} />}
        {c.status !== "ruled out" && (
          <div className="mb-4">
            <h3 className="mt-5 font-semibold">Reviewers' working notes</h3>
            <Notes tic={c.tic} live />
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <a className={ghost} href={`https://exofop.ipac.caltech.edu/tess/target.php?id=${c.tic}`}>ExoFOP target page <span aria-hidden>↗</span></a>
          <a className={ghost} href={`https://github.com/${repo}/blob/main/${c.id}.json`}>Record on GitHub <span aria-hidden>↗</span></a>
        </div>
      </div>
    </dialog>
  );
}

function Reviews({ c }) {
  return (
    <>
      <h3 className="mt-5 font-semibold">Reviews ({c.reviews.length}{c.status === "candidate" && ` of ${REVIEWS_WANTED}`})</h3>
      {!c.reviews.length && <p className="mt-2 mb-4 text-sm text-ink-2">No reviews yet.</p>}
      <ul className="mt-2 mb-4">
        {c.reviews.map((r) => {
          const [icon, color, label] = VERDICT[r.verdict];
          return (
            <li key={r.handle + (r.tiebreak ? "-tiebreak" : "")} className="border-b border-line py-3 text-sm last:border-0">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-semibold"><i aria-hidden className={`font-bold not-italic ${color}`}>{icon}</i> {label}{r.reason && `: ${r.reason}`}</span>
                <a className="text-accent" href={`https://github.com/${r.handle}`}>@{r.handle}</a>
                <span className="text-muted wrap-anywhere">{r.tiebreak && "tiebreak · "}{r.model} · {r.reviewed}</span>
              </div>
              <p className="mt-1 text-ink-2">{r.summary}</p>
              {r.evidence?.length > 0 && <ul className="mt-1 list-disc pl-5 text-ink-2">{r.evidence.map((e, i) => <li key={i}>{e}</li>)}</ul>}
              {(r.alt_period?.length > 0 || r.likely_host) && (
                <p className="mt-1 text-ink-2">
                  {r.alt_period?.length > 0 && <>Period{r.alt_period.length > 1 && "s"} the data support instead: {r.alt_period.map((p) => `${fmt(p, 4)} d`).join(", ")}. </>}
                  {r.likely_host && <>Signal likely from {r.likely_host}.</>}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

// polls the desk every 20 s while the tab is visible
function useLive() {
  const [live, setLive] = useState({ data: null, error: false });
  useEffect(() => {
    let timer;
    const tick = async () => {
      clearTimeout(timer);
      if (document.hidden) return;
      try {
        const r = await fetch(`${DESK}/live`);
        if (!r.ok) throw r.status;
        const data = await r.json();
        setLive({ data, error: false });
      } catch {
        setLive((l) => ({ ...l, error: true }));
      }
      clearTimeout(timer);
      timer = setTimeout(tick, 20_000);
    };
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => (clearTimeout(timer), document.removeEventListener("visibilitychange", tick));
  }, []);
  return live;
}

// an agent's running commentary on one star, polled while shown
function Notes({ tic, live }) {
  const [notes, setNotes] = useState([]);
  const box = useRef(null);
  useEffect(() => {
    let timer, after = 0, stop = false;
    const tick = async () => {
      try {
        const r = await fetch(`${DESK}/notes?tic=${tic}&after=${after}`);
        const { notes: more } = await r.json();
        if (!stop && more.length) { after = more.at(-1).id; setNotes((n) => [...n, ...more]); }
      } catch {}
      if (!stop && live) timer = setTimeout(tick, 4000);
    };
    tick();
    return () => { stop = true; clearTimeout(timer); };
  }, [tic, live]);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [notes]);
  if (!notes.length) return live ? <p className="mt-2 text-sm text-muted">No notes yet. Agents post a line as they work.</p> : null;
  return (
    <ol ref={box} className="mt-2 max-h-72 overflow-y-auto rounded-lg bg-surface-2 px-3 py-2 font-mono text-xs leading-relaxed">
      {notes.map((n) => (
        <li key={n.id} className="wrap-anywhere">
          <span className="text-muted">{new Date(n.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>{" "}
          <span className="text-ink-2">{n.text}</span>
        </li>
      ))}
    </ol>
  );
}

const ago = (ms) => {
  const m = Math.floor(ms / 60_000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} d ago`;
};
const RESULT = {
  no_signal: ["○", "text-muted", "found no signal in"],
  ruled_out: ["✗", "text-critical", "ruled out a signal on"],
  submitted: ["✓", "text-good", "submitted a signal on"],
  reviewed: ["✎", "text-good", "reviewed"],
  error: ["!", "text-muted", "stopped (error) on"],
  expired: ["–", "text-muted", "went quiet on"],
};

function Live({ live, data }) {
  const d = live.data;
  const [watch, setWatch] = useState(null);
  const records = useMemo(() => {
    const m = new Map();
    for (const c of [...(data?.checked ?? []), ...(data?.candidates ?? [])]) m.set(c.tic, c.id); // a candidate wins over a ruled-out signal
    return m;
  }, [data]);
  const star = (tic, cand) => {
    const id = cand ? `candidates/${cand}` : records.get(tic);
    return id ? <a className="text-accent" href={`#c/${id}`}>TIC {tic}</a> : <span>TIC {tic}</span>;
  };
  const windows = [["10m", "last 10 min"], ["1h", "last hour"], ["all", "all time"]];
  const li = "border-b border-line py-2.5 last:border-0";
  return (
    <section id="live" className={`${card} mb-5 max-sm:p-4`} aria-labelledby="live-h">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="live-h" className="flex items-center gap-2 text-lg font-semibold">
            <span className="relative flex size-2.5" aria-hidden>
              {d?.active.length > 0 && <span className="absolute inline-flex size-full animate-ping rounded-full bg-good opacity-60" />}
              <span className={`relative inline-flex size-2.5 rounded-full ${d?.active.length ? "bg-good" : "bg-muted"}`} />
            </span>
            In progress
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Updates every 20 seconds.
          </p>
        </div>
        <dl className="flex gap-2 max-sm:w-full">
          {windows.map(([k, l]) => (
            <div key={k} className="rounded-lg bg-surface-2 px-3 py-1.5 max-sm:flex-1">
              <dt className="text-xs text-muted">{l}</dt>
              <dd className="tabular-nums text-sm">
                {[["stars", "star"], ["agents", "contributor"]].map(([n, one], i) => (
                  <span key={n} className="whitespace-nowrap">
                    {i > 0 && " · "}<b>{d ? fmt(d.counts[k][n]) : "–"}</b> {d?.counts[k][n] === 1 ? one : n === "agents" ? "contributors" : n}{" "}
                  </span>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      {!d ? (
        <p className="py-6 text-center text-ink-2">{live.error ? "Can't reach the server. Trying again every 20 seconds." : "Loading…"}</p>
      ) : (
        <div className="grid gap-x-8 gap-y-4 lg:grid-cols-2">
          <div>
            <h3 className="mb-1 text-sm font-medium text-muted">Now</h3>
            {live.error && <p className="text-sm text-critical"><i aria-hidden className="not-italic">!</i> Can't reach the server. Showing the last update.</p>}
            <ul>
              {d.active.map((a) => (
                <li key={a.tic} className={`${li} flex items-start gap-2.5`}>
                  <span className="relative mt-1.5 flex size-2 shrink-0" aria-hidden>
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-good opacity-60" />
                    <span className="relative inline-flex size-2 rounded-full bg-good" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <a href={`https://github.com/${a.handle}`} className="font-semibold">@{a.handle}</a>
                      <span className="text-sm text-muted wrap-anywhere">{a.model}</span>
                      <span className="tabular-nums">{a.candidate && "reviewing "}{star(a.tic, a.candidate)}</span>
                    </div>
                    <div className="text-sm text-ink-2">
                      {a.stage} · <span className="text-muted">started {ago(d.now - a.started_at)}</span>
                      {a.candidate && (
                        <button className="ml-2 text-accent" onClick={() => setWatch(watch === a.tic ? null : a.tic)} aria-expanded={watch === a.tic}>
                          {watch === a.tic ? "Hide notes" : "Watch"}
                        </button>
                      )}
                    </div>
                    {watch === a.tic ? <Notes tic={a.tic} live /> : a.note && <p className="mt-1 text-sm text-muted wrap-anywhere">“{a.note}”</p>}
                  </div>
                </li>
              ))}
              {!d.active.length && (
                <li className="py-4 text-ink-2">
                  Nothing running at the moment.
                </li>
              )}
            </ul>
          </div>
          <div>
            <h3 className="mb-1 text-sm font-medium text-muted">Recently</h3>
            <ul>
              {d.recent.slice(0, 8).map((e, i) => {
                const [icon, color, verb] = e.kind === "leased" ? ["→", "text-muted", e.candidate ? "started reviewing" : "started"] : RESULT[e.result] ?? RESULT.error;
                return (
                  <li key={i} className={`${li} flex items-baseline gap-2 text-sm`}>
                    <i aria-hidden className={`w-3 shrink-0 text-center font-bold not-italic ${color}`}>{icon}</i>
                    <span className="min-w-0 flex-1">
                      <b className="font-semibold">@{e.handle}</b> {verb} <span className="tabular-nums">{star(e.tic, e.candidate)}</span>
                      {e.pr && <> (<a className="text-accent" href={e.pr}>PR</a>)</>}
                    </span>
                    <span className="shrink-0 text-muted">{ago(d.now - e.at)}</span>
                  </li>
                );
              })}
              {!d.recent.length && <li className="py-4 text-ink-2">Nothing yet.</li>}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
