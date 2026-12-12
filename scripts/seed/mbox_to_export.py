#!/usr/bin/env python3
"""A newsletter's emails (a Gmail Takeout .mbox) as the export the Sources tab reads,
one Markdown file per year, with the creator's own emphasis kept.

    python3 scripts/seed/mbox_to_export.py "<Takeout>.mbox" out/ \
        --sender tim@fourhourbody.com --subject "\\d+-Bullet|5-BF" --slug tim-ferriss-5bf

The first export (Dec 2026) was made from each email's plain-text part, which has no
bold or italics. This reads the HTML part instead and writes the same shape
(src/lib/seed/newsletter.ts reads both):

    ## Saturday, 10 January 2026, 9:05 AM WITA — 5-Bullet Friday — <title>
    - **From:** Tim Ferriss <tim@fourhourbody.com>
    … each paragraph on one line; a section heading between two rules of dashes
      (or, before 2022, a short line ending in a dash) …

Bold is **words**, italics *words*, both ***words***. A link is its words followed by
its address in brackets, as before; the address is the creator's own destination, read
out of the mailing service's click-through link (its last part is the address in
base64), never changed otherwise. Only mail from --sender whose subject has --subject
is read; everything else in the mailbox is left alone, and the subscriber's own
address is never written. The footer (unsubscribe links carry the subscriber's id) is
cut. Standard library only.
"""
import argparse, base64, collections, email.header, email.utils, mailbox, os, quopri, re
from datetime import timedelta, timezone
from html.parser import HTMLParser

BLOCK = {"p", "div", "h1", "h2", "h3", "h4", "h5", "h6", "li", "ul", "ol", "tr", "td", "th", "table", "blockquote", "hr", "center", "section", "article"}
HEADING = {"h2", "h3", "h4"}
SKIP = {"head", "style", "script", "title"}
INVISIBLE = dict.fromkeys(map(ord, "​‌‍⁠﻿­͏"), None)
FOOTER = re.compile(r"unsubscribe|update your (profile|preferences|email)|no longer want to receive|manage your subscription|^FORWARDED THIS MESSAGE|^DO NOT REPLY HERE", re.I)


TRACKER = re.compile(r"https?://(click|el\d*)\.[^/]+/")


def destination(href):
    """The address a click-through link leads to: its last path part is that address in base64.

    None when the link should not be written at all: a mail address (its words already
    say it), or a click-through whose destination cannot be read (the click-through
    itself names the subscriber, so it is never kept).
    """
    href = "".join(href.split())
    last = href.rstrip("/").rsplit("/", 1)[-1]
    if re.fullmatch(r"[A-Za-z0-9_\-=]{8,}", last):
        try:
            out = base64.urlsafe_b64decode(last + "=" * (-len(last) % 4)).decode("utf-8").strip()
            if re.fullmatch(r"https?://\S+", out):
                return out
            if out.startswith("mailto:"):
                return None
            # An address written without its scheme: "tim.blog/podcast".
            if re.fullmatch(r"[a-z0-9-]+(\.[a-z0-9-]+)+(/\S*)?", out, re.I):
                return "https://" + out
        except Exception:
            pass
    return None if TRACKER.match(href) else href


class Reader(HTMLParser):
    """HTML to runs of text with their emphasis, paragraph breaks, headings and link addresses."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out = []          # ("text", str, bold, italic) | ("br",) | ("para",) | ("head+",) | ("head-",) | ("url", str)
        self.bold = self.italic = self.skip = self.hidden = 0
        self.links = []        # open links: [href, had_text]
        self.stack = []        # (tag, bold?, italic?, hidden?)

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        style = (a.get("style") or "").replace(" ", "").lower()
        if tag in SKIP:
            self.skip += 1
            return
        if tag == "br":
            self.out.append(("br",))
            return
        if tag in ("img", "meta", "link", "input", "col", "wbr"):
            return
        hidden = "display:none" in style or "max-height:0" in style or "visibility:hidden" in style
        bold = tag in ("b", "strong") or bool(re.search(r"font-weight:(bold|[6-9]00)", style))
        italic = tag in ("i", "em") or "font-style:italic" in style
        if tag in HEADING:
            bold = False
        self.stack.append((tag, bold, italic, hidden))
        self.bold += bold
        self.italic += italic
        self.hidden += hidden
        if tag in BLOCK:
            self.out.append(("para",))
        if tag == "hr":
            self.out.append(("text", "---", False, False))
            self.out.append(("para",))
        if tag in HEADING:
            self.out.append(("head+",))
        if tag == "a":
            self.links.append([a.get("href") or "", False])

    def handle_endtag(self, tag):
        if tag in SKIP:
            self.skip = max(0, self.skip - 1)
            return
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][0] == tag:
                for t, bold, italic, hidden in reversed(self.stack[i:]):
                    self.bold -= bold
                    self.italic -= italic
                    self.hidden -= hidden
                    if t == "a" and self.links:
                        href, had = self.links.pop()
                        to = destination(href) if had and re.match(r"https?://", href) else None
                        if to:
                            self.out.append(("url", to))
                    if t in HEADING:
                        self.out.append(("head-",))
                    if t in BLOCK:
                        self.out.append(("para",))
                del self.stack[i:]
                return

    def handle_data(self, data):
        if self.skip or self.hidden:
            return
        data = data.translate(INVISIBLE).replace(" ", " ")
        data = re.sub(r"\s+", " ", data)
        if not data:
            return
        if data.strip():
            for link in self.links:
                link[1] = True
        inside_heading = any(t in HEADING for t, *_ in self.stack)
        self.out.append(("text", data, bool(self.bold) and not inside_heading, bool(self.italic) and not inside_heading))


def mark(runs):
    """One line's runs as text: neighbours with the same emphasis joined, markers hugging the words."""
    joined = []
    for kind, value, bold, italic in runs:
        if kind == "text" and not re.search(r"[^\W_]", value):
            bold = italic = False      # punctuation or space alone carries no emphasis
            if joined and joined[-1][0] == "text" and value.strip() == "":
                joined[-1][1] += value  # a space between two emphasised runs stays inside them
                continue
        if joined and joined[-1][0] == "text" and kind == "text" and (joined[-1][2], joined[-1][3]) == (bold, italic):
            joined[-1][1] += value
        else:
            joined.append([kind, value, bold, italic])
    out = ""
    for kind, value, bold, italic in joined:
        if kind == "url":
            out = out.rstrip() + f" ({value})"
            continue
        stars = "*" * (2 * bold + italic)
        core = value.strip()
        if stars and core:
            lead = value[: len(value) - len(value.lstrip())]
            tail = value[len(value.rstrip()):]
            out += f"{lead}{stars}{core}{stars}{tail}"
        else:
            out += value
    out = re.sub(r"[ \t]+", " ", out).strip()
    return out


# A click-through that the email shows as text (some issues write the address out).
WRITTEN = re.compile(r"(\s*\()?https?://(?:click|el\d*)\.[^\s()/]+/[^\s()]+(?(1)\))")


def written(match):
    address = match.group(0).strip().strip("()")
    to = destination(address)
    if not to:
        return ""
    return f" ({to})" if match.group(1) else to


def to_text(html):
    reader = Reader()
    reader.feed(html)
    reader.close()
    paragraphs, lines, runs, heading = [], [], [], False

    def end_line():
        nonlocal runs
        line = mark(runs)
        runs = []
        lines.append(line)

    def end_para():
        nonlocal lines
        end_line()
        # a blank line inside a block (two <br>) starts a new paragraph too
        block = []
        for line in lines + [""]:
            if line:
                block.append(line)
            elif block:
                paragraphs.append(("head" if heading else "text", block))
                block = []
        lines = []

    for item in reader.out:
        if item[0] in ("text", "url"):
            runs.append(item if item[0] == "text" else ("url", item[1], False, False))
        elif item[0] == "br":
            end_line()
        elif item[0] == "para":
            end_para()
        elif item[0] == "head+":
            end_para()
            heading = True
        elif item[0] == "head-":
            end_para()
            heading = False
    end_para()

    out = []
    for kind, block in paragraphs:
        text = "\n".join(block)
        plain = text.replace("*", "")
        if len(out) <= 3 and re.match(r"The latest from author and investor", plain):
            continue                   # the template's own line under the masthead
        if FOOTER.search(plain) and len(out) > 5:
            break
        # A heading with a link in it, or a P.S., is a line of the letter, not a bullet's title.
        if kind == "head" and (re.search(r"\(https?://", plain) or re.match(r"P\.\s?(P\.\s?)*S\b", plain)):
            kind = "text"
        if kind == "head":
            title = re.sub(r"\s+", " ", plain).strip()
            out.append(f"{'-' * len(title)}\n{title}\n{'-' * len(title)}")
            continue
        # Before 2022 a bullet opens with a bold line ending in a dash: that is its heading, kept plain.
        first = block[0].replace("*", "").strip()
        if len(first) <= 90 and re.search(r"\S\s*[—–]$", first) and block[0].startswith("**"):
            block = [first] + block[1:]
            text = "\n".join(block)
        out.append(text)
    return WRITTEN.sub(written, "\n\n".join(out))


def html_of(message):
    for part in message.walk():
        if part.get_content_type() != "text/html":
            continue
        raw = part.get_payload(decode=False)
        encoding = (part.get("Content-Transfer-Encoding") or "").lower()
        if isinstance(raw, str) and encoding != "base64":
            # An mbox file marks a line of the mail that starts with "From " by putting ">"
            # before it. Taken off before decoding: a line may be the middle of a sentence.
            raw = re.sub(r"(?m)^>(>*From )", r"\1", raw)
            data = raw.encode("ascii", "surrogateescape")
            data = quopri.decodestring(data) if encoding == "quoted-printable" else data
        else:
            data = part.get_payload(decode=True)
        return data.decode(part.get_content_charset() or "utf-8", "replace")
    return None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("mbox")
    ap.add_argument("out")
    ap.add_argument("--sender", required=True, help="only mail from this address")
    ap.add_argument("--subject", default="", help="only mail whose subject matches this (a regular expression)")
    ap.add_argument("--slug", default="newsletter", help="file name prefix")
    ap.add_argument("--title", default="Tim Ferriss 5-Bullet Friday")
    ap.add_argument("--zone", default="WITA:8", help="name:hours ahead of UTC for the headings")
    args = ap.parse_args()
    zone_name, ahead = args.zone.split(":")
    zone = timezone(timedelta(hours=float(ahead)))

    years = collections.defaultdict(list)
    seen = set()
    for message in mailbox.mbox(args.mbox):
        name, address = email.utils.parseaddr(message.get("From", ""))
        if address.lower() != args.sender.lower():
            continue
        subject = re.sub(r"\s+", " ", str(email.header.make_header(email.header.decode_header(message.get("Subject", ""))))).strip()
        if not re.search(args.subject, subject, re.I) or not message["Date"]:
            continue
        when = email.utils.parsedate_to_datetime(message["Date"]).astimezone(zone)
        if (when, subject) in seen:
            continue
        seen.add((when, subject))
        html = html_of(message)
        if not html:
            continue
        name = str(email.header.make_header(email.header.decode_header(name))) or address
        years[when.year].append((when, subject, f"{name} <{address}>", to_text(html)))

    os.makedirs(args.out, exist_ok=True)
    for year, issues in sorted(years.items()):
        issues.sort(key=lambda i: i[0])
        parts = [f"# {args.title} — {year} ({len(issues)} issues)\n"]
        for when, subject, sender, text in issues:
            stamp = f"{when:%A, %d %B %Y}, {when.hour % 12 or 12}:{when:%M} {'AM' if when.hour < 12 else 'PM'} {zone_name}"
            parts.append(f"## {stamp} — {subject}\n\n- **From:** {sender}\n\n{text}\n\n---\n")
        path = os.path.join(args.out, f"{args.slug}-{year}.md")
        with open(path, "w", encoding="utf-8") as f:
            f.write("\n".join(parts))
        print(f"{path}: {len(issues)} issues")


if __name__ == "__main__":
    main()
