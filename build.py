"""Rakit HTML offline dari TypeScript yang sudah dikompilasi dan sumber UI."""
import argparse
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
DESTINATION = ROOT / "TempoSlide.html"


def render():
    page = (SRC / "page.html").read_text(encoding="utf-8")
    for tag, file, forbidden in (
        ("/*__STYLE__*/", SRC / "style.css", "</style"),
        ("/*__CORE__*/", ROOT / "build" / "core.js", "</script"),
        ("/*__APP__*/", SRC / "app.js", "</script"),
    ):
        content = file.read_text(encoding="utf-8").rstrip("\n")
        if page.count(tag) != 1 or forbidden in content.lower():
            raise ValueError(f"Isi atau token build tidak valid: {file.name}")
        page = page.replace(tag, content)
    return page.encode("utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    options = parser.parse_args()
    content = render()
    if options.check:
        if not DESTINATION.is_file() or DESTINATION.read_bytes() != content:
            parser.exit(1, "TempoSlide.html berbeda dari source. Jalankan npm run build.\n")
        print("TempoSlide.html identik dengan hasil build.")
    else:
        DESTINATION.write_bytes(content)
        print(f"{DESTINATION.name} dibuat ({len(content)} byte).")


if __name__ == "__main__":
    main()
