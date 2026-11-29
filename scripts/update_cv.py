#!/usr/bin/env python3
"""Merge education and experience from an exported CV into the static site."""

import argparse
import calendar
import difflib
import hashlib
import json
import os
import re
import subprocess
import tempfile
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PROFILE = ROOT / "scripts" / "cv-profile.json"
SECTION_KINDS = {
    "EDUCATION": "education",
    "EXPERIENCE": "research",
    "RESEARCHEXPERIENCE": "research",
    "PROFESSIONALEXPERIENCE": "research",
    "WORKEXPERIENCE": "research",
    "EMPLOYMENT": "research",
}
OTHER_SECTIONS = {
    "RESEARCHMANUSCRIPTS", "MANUSCRIPTS", "PUBLICATIONS", "PROJECTS",
    "TECHNICALPROJECTS", "TECHNICALSKILLS", "SKILLS", "ACTIVITIES", "REFERENCES",
}
MONTHS = {
    name.lower(): month
    for month in range(1, 13)
    for name in (calendar.month_name[month], calendar.month_abbr[month])
}
MONTHS["sept"] = 9


def normalized(text):
    return re.sub(r"[\W_]", "", text.casefold())


def read_date(text, year=None):
    text = text.strip().replace(".", "")
    if re.fullmatch(r"\d{4}", text):
        return text
    parts = text.split()
    if parts and parts[0].lower() in MONTHS:
        year = parts[-1] if len(parts) == 2 else year
        if len(parts) <= 2 and year and re.fullmatch(r"\d{4}", year):
            return f"{year}-{MONTHS[parts[0].lower()]:02}"
    raise ValueError(f"Unsupported date {text!r}")


def read_range(text):
    dates = re.split(r"\s*[–—−-]\s*", text, maxsplit=1)
    end = "present" if dates[-1].casefold() in {"present", "current"} else read_date(dates[-1])
    start = read_date(dates[0], end[:4])
    if end != "present" and start > end + "-12":
        raise ValueError(f"Start date follows end date in {text!r}")
    return start, end


def read_entry(kind, date, heading, location):
    start, end = read_range(date)
    supervisor = ""
    if kind == "education":
        institution, degree = re.split(r"\s+[–—-]\s+", heading, maxsplit=1)
        title = degree
    else:
        title, institution = re.split(r"\s+[–—-]\s+|,\s+", heading, maxsplit=1)
        if re.match(r"(?:Dr|Prof)\.?\s", institution, re.IGNORECASE) and ", " in institution:
            supervisor, institution = institution.split(", ", 1)
            supervisor = re.sub(r"^(?:Dr|Prof)\.?\s+", "", supervisor, flags=re.IGNORECASE)

    # Poppler can split the first letter from the rest of a small-caps word.
    location = re.sub(r"\b([A-Z]) (?=[A-Z]{2,})", r"\1", location).replace(" ,", ",")
    if location.isupper():
        location = ", ".join(part.title() if len(part) > 2 else part for part in location.split(", "))
    return {
        "kind": kind, "title": title.strip(), "institution": institution.strip(),
        "from": start, "through": end, "supervisor": supervisor, "location": location,
        "details": [],
    }


def extract_entries(pdf):
    result = subprocess.run(
        ["pdftotext", "-layout", "-enc", "UTF-8", str(pdf), "-"],
        capture_output=True, text=True, check=True,
    )
    entries = []
    kind = current = None
    for raw in result.stdout.split("\n"):
        if "\f" in raw:
            # CV page headers interrupt the experience section across page breaks.
            current = None
        line = raw.strip()
        if not line:
            continue
        heading = re.sub(r"\s+", "", line).upper()
        if heading in SECTION_KINDS or heading in OTHER_SECTIONS:
            kind = SECTION_KINDS.get(heading)
            current = None
            continue
        if kind is None:
            continue

        columns = re.split(r" {2,}", line, maxsplit=2)
        if len(columns) >= 2 and re.search(r"\b\d{4}\b", columns[0]) and re.match(r"[\dA-Za-z]", columns[0]):
            date, title, *location = columns
            try:
                current = read_entry(kind, date, title, location[0] if location else "")
            except ValueError as error:
                raise ValueError(f"Could not read the {kind} entry dated {date!r}") from error
            entries.append(current)
        elif current and line.startswith(("• ", "▪ ", "– ", "- ")):
            current["details"].append(line[2:])
        elif current and current["details"]:
            current["details"][-1] += " " + line

    if not entries:
        raise ValueError("No education or experience entries found. Use the text-based CV export.")
    return entries


def detail_key(detail):
    normalized_text = re.sub(r"\s+", " ", detail).casefold().strip()
    return hashlib.sha256(normalized_text.encode()).hexdigest()[:16]


def identity(entry):
    return entry["kind"], normalized(entry["institution"]), normalized(entry["title"])


def date_text(value, abbreviate=False):
    if value == "present":
        return "Present"
    if "-" not in value:
        return value
    year, month = value.split("-")
    months = calendar.month_abbr if abbreviate else calendar.month_name
    return f"{months[int(month)]} {year}"


def dates_text(record, short=False):
    start, end = record["from"], record["through"]
    if start == end:
        return date_text(start, short)
    if not short and len(start) == len(end) == 7 and start[:4] == end[:4]:
        return date_text(start).split()[0] + "–" + date_text(end)
    separator = " – " if short and "-" in (start + end) else "–"
    return separator.join((date_text(start, short), date_text(end, short)))


def default_cv(entry):
    if entry["kind"] == "education":
        return {"heading": entry["institution"], "subtitle": entry["title"], "meta": entry["location"]}
    subtitle = f'With {entry["supervisor"]}' if entry["supervisor"] else ""
    meta = " · ".join(dict.fromkeys(filter(None, [entry["institution"], entry["location"]])))
    return {"heading": entry["title"], "subtitle": subtitle, "meta": meta}


def merge_entries(records, entries):
    updates = []
    for entry in entries:
        candidates = [record for record in records if identity(record) == identity(entry)]
        exact = [record for record in candidates if record["from"] == entry["from"]]
        overlap = [
            record for record in candidates
            if max(record["from"], entry["from"]) <= min(record["through"], entry["through"]) + "-12"
        ]
        matches = exact or overlap
        if len(matches) > 1:
            raise ValueError(f'Multiple records match {entry["title"]} at {entry["institution"]}. Review the dates.')
        details = entry["details"]
        if not matches:
            record = {key: value for key, value in entry.items() if key != "details"}
            record["cv"] = default_cv(entry)
            record["seen"] = []
            next_older = next(
                (index for index, old in enumerate(records)
                 if old["kind"] == record["kind"] and old["from"] < record["from"]),
                len(records),
            )
            records.insert(next_older, record)
            updates.append(f'Added {record["title"]} · {record["institution"]} ({dates_text(record)})')
        else:
            record = matches[0]
            if record["cv"] is None:
                record["cv"] = default_cv(entry)
                updates.append(f'Added {record["title"]} to the web CV')
            if (record["from"], record["through"]) != (entry["from"], entry["through"]):
                record.update({key: entry[key] for key in ("from", "through")})
                record.get("timeline", {}).pop("date", None)
                updates.append(f'Updated dates for {record["title"]} · {record["institution"]} ({dates_text(record)})')
            if entry["supervisor"] and entry["supervisor"] != record.get("supervisor"):
                record["supervisor"] = entry["supervisor"]
                if record["cv"]:
                    record["cv"]["subtitle"] = f'With {entry["supervisor"]}'
                record.get("timeline", {}).pop("context", None)
                updates.append(f'Updated supervisor for {record["title"]} · {record["institution"]}')
            if entry["location"] and entry["location"] != record.get("location"):
                meta = record["cv"].get("meta", "").split(" · ")
                if record.get("location") in meta:
                    record["cv"]["meta"] = " · ".join(
                        entry["location"] if part == record["location"] else part for part in meta
                    )
                    updates.append(f'Updated location for {record["title"]} · {record["institution"]}')
                record["location"] = entry["location"]
        new_details = []
        for detail in details:
            key = detail_key(detail)
            if key not in record["seen"]:
                record["seen"].append(key)
                new_details.append(detail)
        if new_details and record["cv"]:
            for detail in new_details:
                gpa = re.fullmatch(r"(?:Cumulative )?GPA:\s*(.+?)\.?", detail, flags=re.IGNORECASE)
                if gpa and record["kind"] == "education":
                    subtitle = record["cv"]["subtitle"].split(" · GPA", 1)[0]
                    record["cv"]["subtitle"] = f"{subtitle} · GPA {gpa[1]}"
                else:
                    record["cv"].setdefault("bullets", []).append(detail)
            updates.append(f'Added {len(new_details)} CV detail(s) for {record["title"]}')
    return updates


def render_cv(records, kind):
    lines = []
    for record in records:
        cv = record["cv"]
        if record["kind"] != kind or cv is None:
            continue
        meta = " · ".join(filter(None, (dates_text(record), cv.get("meta"))))
        heading = f'<h3>{escape(cv["heading"])}</h3>'
        if cv.get("subtitle"):
            heading += f'<p class="entry-subtitle">{escape(cv["subtitle"])}</p>'
        lines += [
            '      <div class="cv-entry">',
            f'        <p class="eyebrow">{escape(meta)}</p>',
            f'        {heading}',
        ]
        lines += [f"        <p>{escape(paragraph)}</p>" for paragraph in cv.get("paragraphs", [])]
        if cv.get("bullets"):
            lines += ["        <ul>"]
            lines += [f"          <li>{escape(item)}</li>" for item in cv["bullets"]]
            lines += ["        </ul>"]
        lines += ["      </div>"]
    return "\n".join(lines)


def render_timeline(records):
    lines = []
    for record in sorted(records, key=lambda entry: entry["from"], reverse=True):
        timeline = record.get("timeline", {})
        education = record["kind"] == "education"
        title = record["institution"] if education else record["title"]
        context = record["title"] if education else " · ".join(filter(None, (record["institution"], record["supervisor"])))
        data = {key: record[key] for key in ("from", "through", "kind")}
        data.update({key: timeline[key] for key in ("title", "subtitle") if key in timeline})
        attrs = " ".join(f'data-{key}="{escape(value)}"' for key, value in data.items())
        bar = " ongoing" if record["through"] == "present" else ""
        if len(record["from"]) == 4 or len(record["through"]) == 4:
            if record["through"] != "present":
                bar = " year-range"
        lines += [
            f'            <li class="timeline-row" {attrs}>',
            '              <div class="timeline-entry">',
            f"                <h3>{escape(timeline.get('heading', title))}</h3>",
            f"                <p>{escape(timeline.get('context', context))}</p>",
            f'                <span class="timeline-date">{escape(timeline.get("date", dates_text(record, short=True)))}</span>',
            '              </div>',
            f'              <div class="timeline-track" aria-hidden="true"><i class="timeline-bar{bar}"></i></div>',
            '            </li>',
        ]
    return "\n".join(lines)


def replace_block(html, name, lines, indent):
    start = f"{indent}<!-- cv-sync:{name}:start"
    end = f"{indent}<!-- cv-sync:{name}:end -->"
    matches = list(re.finditer(re.escape(start) + r"(?: ([a-f0-9]{16}))? -->\n", html))
    if len(matches) != 1 or html.count(end) != 1:
        raise ValueError(f"Missing or repeated {name} markers")
    marker = matches[0]
    previous, foot = html[marker.end():].split(end, 1)
    previous_digest = hashlib.sha256(previous.encode()).hexdigest()[:16]
    if marker[1] and marker[1] != previous_digest:
        raise ValueError(
            f"The generated {name} block was edited. Save its changes in scripts/cv-profile.json, "
            "then restore the generated block and rerun."
        )
    body = lines + "\n"
    digest = hashlib.sha256(body.encode()).hexdigest()[:16]
    return f"{html[:marker.start()]}{start} {digest} -->\n{body}{end}{foot}"


def write_file(path, payload):
    if path.exists() and path.read_bytes() == payload:
        return
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temp:
        temp_path = Path(temp.name)
        try:
            temp.write(payload)
            temp.close()
            temp_path.chmod((path.stat().st_mode & 0o777) if path.exists() else 0o644)
            os.replace(temp_path, path)
        finally:
            temp_path.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path, nargs="?", default=ROOT / "CV.pdf")
    parser.add_argument("--apply", action="store_true", help="Write the previewed site updates")
    parser.add_argument("--publish-pdf", action="store_true", help="Also replace the site's downloadable CV with the supplied PDF")
    args = parser.parse_args()

    try:
        pdf = args.pdf.resolve()
        entries = extract_entries(pdf)
        records = json.loads(PROFILE.read_text(encoding="utf-8"))
        updates = merge_entries(records, entries)
        cv = ROOT / "cv.html"
        home = ROOT / "index.html"
        old_cv = cv.read_text(encoding="utf-8")
        old_home = home.read_text(encoding="utf-8")
        new_cv = replace_block(old_cv, "education", render_cv(records, "education"), "      ")
        new_cv = replace_block(new_cv, "experience", render_cv(records, "research"), "      ")
        new_home = replace_block(old_home, "journey", render_timeline(records), "            ")

        if args.publish_pdf or pdf == ROOT / "CV.pdf":
            pdf_data = pdf.read_bytes()
            digest = hashlib.sha256(pdf_data).hexdigest()[:12]
            new_cv = re.sub(r'href="CV\.pdf(?:\?[^"]*)?"', f'href="CV.pdf?v={digest}"', new_cv, count=1)
        if args.publish_pdf:
            print("The supplied PDF will become the downloadable CV when these changes are published.")
        for update in updates:
            print(update)
        for path, old, new in ((cv, old_cv, new_cv), (home, old_home, new_home)):
            for line in difflib.unified_diff(old.splitlines(), new.splitlines(), path.name, path.name, lineterm=""):
                print(line)

        if args.apply:
            if args.publish_pdf:
                write_file(ROOT / "CV.pdf", pdf_data)
            write_file(cv, new_cv.encode())
            write_file(home, new_home.encode())
            write_file(PROFILE, (json.dumps(records, ensure_ascii=False, indent=2) + "\n").encode())
            print("Updated local website files.")
        elif updates or new_cv != old_cv or new_home != old_home or args.publish_pdf:
            print("Preview only. Run with --apply to write these changes.")
        else:
            print("No changes.")
    except FileNotFoundError as error:
        parser.exit(1, f"Could not find {error.filename}. The updater needs Poppler's pdftotext and a CV PDF.\n")
    except (subprocess.CalledProcessError, ValueError) as error:
        parser.exit(1, f"CV import stopped before applying changes. {error}\n")


if __name__ == "__main__":
    main()
