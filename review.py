#!/usr/bin/env python3
"""Check an agent's review of a potential candidate.

    python review.py reviews/<candidate>/<login>.json [--author LOGIN] [--out PATH]

A review is the agent's own judgement, so unlike vet.py nothing is re-measured: this only checks the file is
well-formed, about a candidate that exists, and filed under the PR author's login. Exit 0 = valid, 1 = invalid.
"""
import argparse
import json
import pathlib
import re
import sys
from datetime import datetime, timezone

ROOT = pathlib.Path(__file__).parent
VERDICTS = ("planet-like", "false-positive", "unsure")
REASONS = ("eclipsing binary", "blend", "systematic", "stellar variability", "other")  # required for false-positive
PATH = re.compile(r"^reviews/(\d+-[a-z0-9-]+)/([a-z0-9-]{1,39})(\.tiebreak)?\.json$")  # .tiebreak: the extra review after 3, from a login that has not reviewed it
# optional, for findings a verdict can't carry: the period(s) the data support instead of the candidate's (a known planet's
# catalogue period that the light curve contradicts, or two real dips at the wrong spacing), and the star the signal comes
# from when it is not the target. Shown with the review; verdicts are compared without them.
MAX_ALT_PERIODS = 5
HOST = re.compile(r"^(TIC \d{1,10}|Gaia DR3 \d{6,20})$")


def check(path, src, author=None):
    """Review at repo path `path`, contents read from file `src`. Returns (review to store, []) or (None, [problems])."""
    m = PATH.match(path)
    if not m:
        return None, ["file must be reviews/<candidate>/<your github login, lowercase>.json (or .tiebreak.json)"]
    cand, login, extra = m.groups()
    problems = []
    if author is not None and login != author.lower():
        problems.append(f"filed under {login!r} but the PR is from {author!r}")
    if any(f.name != pathlib.Path(path).name for f in (ROOT / "reviews" / cand).glob(f"{login}.*json")):
        problems.append(f"{login!r} already reviewed {cand!r}: one review per account")
    if not (ROOT / "candidates" / f"{cand}.json").exists():
        problems.append(f"no potential candidate {cand!r} in candidates/")
    try:
        r = json.loads(pathlib.Path(src).read_text())
    except (OSError, ValueError) as e:
        return None, problems + [f"unreadable JSON: {e}"]
    if not isinstance(r, dict):
        return None, problems + ["not a JSON object"]
    text = lambda k, n: isinstance(r.get(k), str) and 0 < len(r[k].strip()) <= n
    if r.get("verdict") not in VERDICTS:
        problems.append(f"verdict must be one of {', '.join(VERDICTS)}")
    if r.get("verdict") == "false-positive" and r.get("reason") not in REASONS:
        problems.append(f"a false-positive needs a reason: one of {', '.join(REASONS)}")
    if not text("summary", 600):
        problems.append("summary: 1-600 characters on what you checked and why you concluded it")
    ev = r.get("evidence", [])
    if not (isinstance(ev, list) and len(ev) <= 12):
        problems.append(f"evidence: a list of at most 12 lines (got {len(ev) if isinstance(ev, list) else type(ev).__name__})")
    else:
        problems += [f"evidence line {i + 1}: {len(e) if isinstance(e, str) else 'not text'} characters (1-300 allowed)"
                     for i, e in enumerate(ev) if not (isinstance(e, str) and 0 < len(e) <= 300)]
    if not text("model", 64):
        problems.append("model: the model id that did the review")
    alt = r.get("alt_period")
    if alt is not None and not (isinstance(alt, list) and 0 < len(alt) <= MAX_ALT_PERIODS
                                and all(isinstance(p, (int, float)) and not isinstance(p, bool) and 0 < p < 10000 for p in alt)):
        problems.append(f"alt_period (optional): a list of 1-{MAX_ALT_PERIODS} periods in days, each above 0 and below 10000")
    if r.get("likely_host") is not None and not (isinstance(r["likely_host"], str) and HOST.match(r["likely_host"].strip())):
        problems.append('likely_host (optional): "TIC <id>" or "Gaia DR3 <source id>"')
    if problems:
        return None, problems
    keep = {k: r[k].strip() if isinstance(r[k], str) else r[k] for k in ("verdict", "reason", "summary", "evidence", "model", "alt_period", "likely_host") if k in r}
    return keep | ({extra[1:]: True} if extra else {}) | {"candidate": cand, "handle": login, "reviewed": datetime.now(timezone.utc).date().isoformat()}, []


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("file", help="the review file (in CI: a copy of the PR's file)")
    ap.add_argument("--path", help="its path in the PR, if the file is a copy (CI)")
    ap.add_argument("--author", help="PR author login (CI)")
    ap.add_argument("--out", action="store_true", help="on success, write the stored review to its path")
    a = ap.parse_args()
    path = a.path or a.file
    review, problems = check(path, a.file, a.author)
    if problems:
        print("**REJECTED** review\n\n" + "\n".join(f"- {p}" for p in problems))
        return 1
    done = "**RECORDED**" if a.out else "valid (not submitted: open a PR to record it)"
    print(f"{done} review of `{review['candidate']}` by @{review['handle']}: {review['verdict']}")
    if a.out:
        out = ROOT / path
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(review, indent=2) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
