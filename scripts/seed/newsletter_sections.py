"""Read an exported newsletter file and print its product sections.

Superseded for storing sources: the app now reads the export itself
(src/lib/seed/newsletter.ts, the Sources tab of the curation screen), keeping
whole sections. This script stays as the record of how the first run read the
files, and for looking at an export from a shell.

For the seed pipeline (docs/seed-runbook.md): the first step of extracting
candidates from 5-Bullet Friday. The exports are Vini's own (one Markdown
file per year, each issue under a "## <date> — 5-Bullet Friday — <title>"
heading, each section's heading between two rules of dashes). They hold whole
newsletters, so they are not in this repository; pass their paths.

    python3 scripts/seed/newsletter_sections.py path/to/tim-ferriss-5bf-2026.md > sections.json

Prints JSON: [{issue, published (UTC), external_id, section, text}], where
`text` is the section's first paragraph with the link addresses in brackets
left out. That is exactly what goes into sources.raw_text for the sections a
candidate is taken from, so a quote copied from `text` passes the database's
word-for-word check.
"""
import datetime, json, re, sys

RULE = re.compile(r"^-{5,}\s*$")
LINK = re.compile(r"\s*\(https?://(?:[^()\s]|\([^()\s]*\))*\)")
# Section headings that name something he uses, owns or is reading; and the ones that never are products.
PRODUCT = re.compile(r"using|purchase|gadget|tool|app\b|supplement|gear|wearing|drinking|eating|product|tech|device|favorite|i use|book|audiobook|game|software|bought|trying|testing|snack|coffee|kitchen|travel|gift", re.I)
NOT_PRODUCT = re.compile(r"^P\.?P?\.?S|quote|pondering|article|watching|documentary|podcast episode|profile|poem|video|blog post|series|celebrating|passage|song|track|album|listening to$|what i.m reading$", re.I)


def issues(path):
    for part in re.split(r"^## ", open(path, encoding="utf-8").read(), flags=re.M)[1:]:
        head, _, body = part.partition("\n")
        yield head.strip(), body


def sections(body):
    lines, out, name, buf, i = body.split("\n"), [], None, [], 0
    while i < len(lines):
        if RULE.match(lines[i]) and i + 2 < len(lines) and RULE.match(lines[i + 2]) and lines[i + 1].strip():
            if name is not None:
                out.append((name, "\n".join(buf).strip()))
            name, buf, i = re.sub(r"\s+", " ", lines[i + 1].strip()), [], i + 3
            continue
        if name is not None:
            buf.append(lines[i])
        i += 1
    if name is not None:
        out.append((name, "\n".join(buf).strip()))
    return out


def published(issue):
    """'Saturday, 10 January 2026, 9:05 AM WITA — …' → (UTC timestamp, '5bf-2026-01-10'). WITA is UTC+8."""
    day, month, year, hour, minute, half = re.match(r"\w+, (\d{2}) (\w+) (\d{4}), (\d+):(\d{2}) (AM|PM) WITA", issue).groups()
    local = datetime.datetime.strptime(f"{day} {month} {year}", "%d %B %Y").replace(hour=int(hour) % 12 + (12 if half == "PM" else 0), minute=int(minute))
    return (local - datetime.timedelta(hours=8)).strftime("%Y-%m-%dT%H:%M:00Z"), "5bf-" + local.strftime("%Y-%m-%d")


def first_paragraph(text):
    return LINK.sub("", re.sub(r"\s+", " ", re.split(r"\n\s*\n", text.strip())[0]).strip())


if __name__ == "__main__":
    out = []
    for path in sys.argv[1:]:
        for issue, body in issues(path):
            when, external_id = published(issue)
            for name, text in sections(body):
                if PRODUCT.search(name) and not NOT_PRODUCT.search(name):
                    out.append({"issue": issue, "published": when, "external_id": external_id, "section": name, "text": first_paragraph(text)})
    json.dump(out, sys.stdout, ensure_ascii=False, indent=1)
