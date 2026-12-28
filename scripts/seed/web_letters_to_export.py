#!/usr/bin/env python3
"""A newsletter's public web copies (a WordPress site's own posts) as the export the
Sources tab reads, one Markdown file per year, with the creator's emphasis and links kept.

Written for Chris Williamson's 3 Minute Monday, whose every issue since June 2020 is on
his site. First save the posts, a page at a time, then convert them:

    curl -s "https://chriswillx.com/wp-json/wp/v2/posts?per_page=100&page=1&_fields=id,slug,date,link,title,categories,content" -o in/p1.json   # … p2, p3
    python3 scripts/seed/web_letters_to_export.py in/ out/ --category 17 \
        --name "3 Minute Monday" --from "Chris Williamson" --slug chris-williamson-3mm

The shape is mbox_to_export.py's (src/lib/seed/newsletter.ts reads both), and so is the
reading of the HTML. What is this letter's own is where a section starts: the opening
essay, "Modern Wisdom" (the week's episodes), each numbered "Thing I've learned", the
"Life hack", and what follows "PS". Its bold title opens each section's text, because it
often is the recommendation; the heading repeats it, so a session can find it. The
sign-off and the links under it are left out. links.csv lists each issue's id and public
address. Standard library only.
"""
import argparse, collections, csv, glob, html, json, os, re
from datetime import datetime

import mbox_to_export as mail

# Those rules are for emails. Here "unsubscribe" is a word he uses, not a footer.
mail.FOOTER = re.compile(r"(?!)")
# His mailing service's click-through hosts: 28d3c607.click.convertkit-mail4.com, preview.convertkit-mail4.com.
mail.TRACKER = re.compile(r"https?://([^./]+\.)?(click|preview)\.convertkit[^/]*/")
mail.WRITTEN = re.compile(r"(\s*\()?https?://(?:[^\s()./]+\.)?(?:click|preview)\.convertkit[^\s()/]*/[^\s()]+(?(1)\))")

PARTS = {"MODERN WISDOM": "Modern Wisdom", "THINGS I'VE LEARNED": "Things I've learned", "LIFE HACK": "Life hack", "LIFE HACKS": "Life hack"}


def plain(text):
    text = re.sub(r"\s*\(https?://[^\s()]*(\([^\s()]*\)[^\s()]*)*\)", "", text)
    return re.sub(r"\s+", " ", text.replace("*", "")).strip()


def paragraphs(source):
    """Every paragraph as its lines, rules of dashes taken off."""
    for block in mail.to_text(source).split("\n\n"):
        lines = [l.strip() for l in block.split("\n") if l.strip() and not re.fullmatch(r"-{3,}|=+", l.strip())]
        if lines:
            yield lines


def sections(source):
    out, part, closed = [["Introduction", []]], None, False
    for lines in paragraphs(source):
        while lines:
            first = plain(lines[0])
            key = first.upper().replace("’", "'").rstrip(":")
            if key in PARTS:
                part, closed = PARTS[key], False
                out.append([part, []])
                lines = lines[1:]
                continue
            if re.match(r"P\.?S\b[.:]?", first) and part:
                rest = re.sub(r"^\W*P\.?S\b[.:]?\W*?(?=\w|$)", "", lines[0]).strip()
                part, closed = "P.S.", False
                out.append([part, []])
                lines = ([rest] if rest else []) + lines[1:]
                if lines:
                    out[-1][1].append(" ".join(lines))
                lines = []
                continue
            # "Big love,"; in the first weeks a closing sentence ending in his name.
            if part and (re.match(r"(Big love|Much love)\b", first) and len(first) < 40 or re.search(r"\bChris x\W*$", plain(" ".join(lines)))):
                closed = True
            if closed:
                break
            number = re.match(r"\W*(\d{1,2})\.(?:\s+|$)", first)
            if part == "Things I've learned" and number and int(number[1]) == 1 + sum(h.startswith(part + " ") for h, _ in out):
                out.append([f"{part} {number[1]}", []])
                rest = re.sub(r"^(\W*?)\d{1,2}\.\s*", r"\1", lines[0]).strip()
                lines = ([rest] if plain(rest) else []) + lines[1:]
                continue
            # A bold line with more lines under it is a title: a paragraph of its own.
            if len(lines) > 1 and re.fullmatch(r"\*\*.+\*\*", lines[0]):
                out[-1][1].append(lines[0])
                lines = lines[1:]
                continue
            out[-1][1].append(" ".join(lines))
            lines = []
    done = []
    for heading, paras in out:
        paras = [p for p in paras if plain(p)]
        if not paras:
            continue
        if heading.startswith(("Life", "Things")) and len(plain(paras[0])) <= 90:
            heading = f"{heading}: {plain(paras[0]).rstrip('.')}"
        done.append((heading, paras))
    return done


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("posts", help="folder of saved wp-json pages")
    ap.add_argument("out")
    ap.add_argument("--category", type=int, required=True)
    ap.add_argument("--name", required=True)
    ap.add_argument("--from", dest="sender", required=True)
    ap.add_argument("--slug", required=True)
    args = ap.parse_args()

    posts = {}
    for path in glob.glob(os.path.join(args.posts, "p*.json")):
        with open(path, encoding="utf-8") as f:
            for post in json.load(f):
                if args.category in post["categories"]:
                    posts[post["id"]] = post
    years, links, days, left = collections.defaultdict(list), [], collections.Counter(), []
    prefix = re.sub(r"[^a-z0-9]+", "-", args.name.lower()).strip("-")
    for post in sorted(posts.values(), key=lambda p: (p["date"], p["id"])):
        when = datetime.fromisoformat(post["date"])
        title = re.sub(r"\s+", " ", html.unescape(post["title"]["rendered"])).strip()
        title = re.sub(rf"^(3MM|{re.escape(args.name)})\s*[:–—-]\s*", "", title).replace(" — ", " - ")
        found = sections(post["content"]["rendered"])
        if len(found) < 2:
            left.append(f"{post['date'][:10]} {title}")
            continue
        day = f"{when:%Y-%m-%d}"
        days[day] += 1
        links.append((f"{prefix}-{day}" + (f"-{days[day]}" if days[day] > 1 else ""), post["link"], title))
        stamp = f"{when:%A}, {when.day} {when:%B %Y}, {when.hour % 12 or 12}:{when:%M} {'AM' if when.hour < 12 else 'PM'} UTC"
        body = []
        for heading, paras in found:
            if heading != "Introduction":
                rule = "-" * max(5, len(heading))
                body.append(f"{rule}\n{heading}\n{rule}")
            body += paras
        years[when.year].append(f"## {stamp} — {args.name} — {title}\n\n- **From:** {args.sender}\n\n" + "\n\n".join(body) + "\n\n---\n")

    os.makedirs(args.out, exist_ok=True)
    for year, issues in sorted(years.items()):
        path = os.path.join(args.out, f"{args.slug}-{year}.md")
        with open(path, "w", encoding="utf-8") as f:
            f.write(f"# {args.sender}, {args.name} — {year} ({len(issues)} issues)\n\n" + "\n".join(issues))
        print(f"{path}: {len(issues)} issues")
    with open(os.path.join(args.out, "links.csv"), "w", encoding="utf-8", newline="") as f:
        csv.writer(f).writerows([("external_id", "url", "title"), *links])
    if left:
        print("left out, no sections found:", *left, sep="\n  ")


if __name__ == "__main__":
    main()
