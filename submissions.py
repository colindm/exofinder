"""Process PR data using only programs from main. No fork checkout or merge."""
import base64
from datetime import datetime, timezone, timedelta
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time

import review

REPO = "colindm/exofinder"
CANDIDATE = re.compile(r"candidates/([0-9]+)-[a-z0-9-]+\.json")
ACK = "<!-- exofinder:received -->"
FIELDS = "number,author,changedFiles,files,comments,headRefOid,createdAt,isDraft,baseRefName"


def run(*args):
    return subprocess.check_output(args, text=True).strip()


def api(path):
    return json.loads(run("gh", "api", f"repos/{REPO}/{path}"))


def marked(pr, marker):
    return any(c["author"]["login"] in ("github-actions", "github-actions[bot]")
               and c["body"].startswith(marker) for c in pr["comments"])


def result_marker(pr):
    return f"<!-- exofinder:processed:{pr['headRefOid']} -->"


def submission(pr):
    files = pr["files"]
    if pr["changedFiles"] == len(files) == 1 and files[0]["changeType"] == "ADDED":
        path = files[0]["path"]
        if len(path) <= 220 and (review.PATH.fullmatch(path) or CANDIDATE.fullmatch(path)):
            return path


def comment(pr, body):
    time.sleep(2)  # Space out writes when a backlog arrives.
    run("gh", "pr", "comment", str(pr["number"]), "--body", body)


def alert(title, body):
    # One assigned issue per incident. A resolved incident can alert again.
    issues = api("issues?creator=github-actions%5Bbot%5D&state=open&per_page=100")
    issue = next((i for i in issues if i["title"] == title), None)
    if not body:
        if issue:
            run("gh", "issue", "close", str(issue["number"]))
    elif not issue:
        run("gh", "issue", "create", "--assignee", "colindm", "--title", title, "--body", body)
    elif issue["body"] != body:
        # Editing an issue alone may not notify its assignee when another PR stalls.
        added = sorted(set(body.splitlines()) - set(issue["body"].splitlines()))
        if added and all(line.startswith("- #") for line in added):
            run("gh", "issue", "comment", str(issue["number"]), "--body",
                "@colindm Additional PRs have waited over 24 hours.\n\n" + "\n".join(added))
        run("gh", "api", "-X", "PATCH", f"repos/{REPO}/issues/{issue['number']}", "-f", f"body={body}")


def scan(prs, *, notify=True):
    pending, stale = [], []
    cutoff = datetime.now(timezone.utc) - timedelta(hours=24)
    for pr in prs:
        if pr["isDraft"] or pr["baseRefName"] != "main" or marked(pr, result_marker(pr)):
            continue
        path = submission(pr)
        if notify and not marked(pr, ACK):
            message = ("Your submission is queued for automated checks. We’ll post the result here."
                       if path else "This PR needs a maintainer’s review. Only single new candidate or review files are processed automatically.")
            comment(pr, f"{ACK}\nThanks for contributing to Exofinder! {message}")
        if datetime.fromisoformat(pr["createdAt"].replace("Z", "+00:00")) <= cutoff:
            stale.append(pr["number"])
        if path:
            pending.append((pr, path))
    if notify:
        alert("Exofinder PRs waiting over 24 hours",
              "\n".join(f"- #{n}" for n in sorted(stale)))
    return pending


def read_data(pr, path):
    # Use the immutable commit from the same snapshot as the file list.
    obj = api(f"contents/{path}?ref={pr['headRefOid']}")
    if obj["type"] != "file" or obj["size"] > 65536 or obj["encoding"] != "base64":
        raise ValueError("Expected one JSON file of at most 64 KiB.")
    data = base64.b64decode(obj["content"])
    item = json.loads(data.decode("utf8"))
    if not isinstance(item, dict):
        raise ValueError("Expected a JSON object.")
    if match := CANDIDATE.fullmatch(path):
        if str(item.get("tic")) != match[1]:
            raise ValueError("The filename must start with the submitted TIC.")
    return data


def current(pr):
    live = api(f"pulls/{pr['number']}")
    return (live["state"] == "open" and not live["draft"] and live["base"]["ref"] == "main"
            and live["head"]["sha"] == pr["headRefOid"])


def judge(pr, path):
    author = pr["author"]["login"]
    try:
        data = read_data(pr, path)
    except (ValueError, RecursionError):
        return False, "**REJECTED** Submit a JSON object up to 64 KiB with a matching TIC for candidates."
    out = Path(path)
    if out.exists():
        # Recover if a push succeeded but the comment or close failed.
        last = run("git", "log", "-1", "--format=%s", "--", path)
        if last.endswith(f"(#{pr['number']} {pr['headRefOid']})"):
            return True, "**RECORDED** This submission was already saved."
        return False, "**REJECTED** This file already exists on main. Please check for a duplicate."
    with tempfile.NamedTemporaryFile() as src:
        src.write(data)
        src.flush()
        if path.startswith("reviews/"):
            args = ["review.py", src.name, "--path", path, "--author", author, "--out"]
        else:
            args = ["vet.py", src.name, "--handle", author, "--record", out.name]
        env = {k: v for k, v in os.environ.items() if k not in ("GH_TOKEN", "GITHUB_TOKEN")}
        check = subprocess.run([sys.executable, *args], stdout=subprocess.PIPE, text=True,
                               timeout=1800, env=env)
    if check.returncode not in (0, 1) or not check.stdout.startswith(("**RECORDED**", "**ACCEPTED**", "**REJECTED**")):
        # JSON quoting keeps multiline errors from being interpreted as runner commands.
        print("Validator exit", check.returncode, json.dumps(check.stdout[:1500]), flush=True)
        raise RuntimeError("Validator failed, retry next run")
    if not current(pr):
        raise RuntimeError("PR changed during validation")
    if check.returncode == 0 and not out.exists():
        raise RuntimeError("Missing validated output")
    paths = [path] if out.exists() else []
    if path.startswith("candidates/"):
        checked = Path("checked") / out.name
        if checked.exists():
            if out.exists():
                checked.unlink()
            paths.append(str(checked))
    if paths:
        run("git", "add", "--", *paths)
        if run("git", "diff", "--cached", "--name-only"):
            run("git", "commit", "-qm", f"Record {path} (#{pr['number']} {pr['headRefOid']})")
            run("git", "push", "origin", "HEAD:main")
    return check.returncode == 0, check.stdout.strip().replace("@", "@\u200b")[:8000]


def process(pending):
    failed = []
    start = run("git", "rev-parse", "HEAD")
    try:
        for pr, path in pending:
            print(f"Processing #{pr['number']}", flush=True)
            try:
                accepted, report = judge(pr, path)
                if current(pr):
                    if accepted:
                        run("gh", "pr", "close", str(pr["number"]), "--comment", report)
                    else:
                        comment(pr, result_marker(pr) + "\n" + report)
            except Exception as exc:
                print(f"#{pr['number']} needs retry ({type(exc).__name__})", json.dumps(str(exc)[:500]))
                failed.append(pr["number"])
                # Never let a later push include unverified or unpushed changes.
                if run("git", "status", "--porcelain") or run("git", "log", "--oneline", "origin/main..HEAD"):
                    break
    finally:
        if run("git", "rev-parse", "origin/main") != start:
            run("gh", "workflow", "run", "publish.yml", "--ref", "main")
    if failed:
        raise RuntimeError(f"Retry needed for {failed}")


def monitor():
    for name in ("publish", "submissions"):
        runs = api(f"actions/workflows/{name}.yml/runs?branch=main&status=completed&per_page=10")
        latest = next((r for r in runs["workflow_runs"] if r["conclusion"] != "cancelled"), None)
        if latest:
            print(name, latest["conclusion"], latest["html_url"])
            alert(f"Exofinder {name} failed", "" if latest["conclusion"] == "success"
                  else f"Inspect the failed run: {latest['html_url']}")


def open_prs():
    return reversed(json.loads(run("gh", "pr", "list", "--limit", "1000", "--json", FIELDS)))


def main(mode):
    if mode == "monitor":
        return monitor()
    pending = scan(open_prs(), notify=mode == "intake")
    candidates = [p for p in pending if p[1].startswith("candidates/")]
    with open(os.environ["GITHUB_OUTPUT"], "a") as output:
        print(f"pending={len(pending)}", file=output)
        print(f"candidates={len(candidates)}", file=output)
    if mode == "intake":
        return
    # Only intake posts acknowledgments. Refresh from GitHub after acquiring the writer lock.
    batch = [p for p in pending if p[1].startswith("reviews/")] if mode == "reviews" else candidates[:4]
    process(batch)


if __name__ == "__main__":
    main(sys.argv[1])
