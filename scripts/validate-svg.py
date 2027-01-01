"""Check the generated Developer Room SVG using the Python standard library."""

import re
import sys
from pathlib import Path
from xml.etree import ElementTree as ET


SVG = "{http://www.w3.org/2000/svg}"
PLACEHOLDER = re.compile(r"{{[^{}]*}}")
REQUIRED_IDS = {
    "room", "day-sky", "night-sky", "weather", "rain", "wall-clock",
    "hour-hand", "minute-hand", "bookshelf", "tech-stack", "latest-commits",
    "editor", "editor-code", "left-hand", "right-hand", "sleeping-cat",
}


def validate(source):
    if re.search(r"<!DOCTYPE|<!ENTITY", source, re.IGNORECASE):
        raise ValueError("Deklarasi DTD dan entitas dilarang.")
    root = ET.fromstring(source)
    if root.tag != SVG + "svg" or root.get("data-theme") not in {"day", "night"}:
        raise ValueError("Root SVG atau tema ruangan tidak valid.")

    ids = set()
    references = set()
    # A commit subject may contain literal template syntax.
    commit_text = set(root.findall(f".//{SVG}g[@class='commit']/{SVG}text"))
    for element in root.iter():
        if (element not in commit_text and PLACEHOLDER.search(element.text or "")) or \
                PLACEHOLDER.search(element.tail or ""):
            raise ValueError("Placeholder SVG belum terisi.")
        if element.tag in {SVG + "script", SVG + "foreignObject"}:
            raise ValueError("Elemen aktif tidak diizinkan.")
        identifier = element.get("id")
        if identifier:
            if identifier in ids:
                raise ValueError(f"ID duplikat: {identifier}")
            ids.add(identifier)

        for name, value in element.attrib.items():
            if PLACEHOLDER.search(value):
                raise ValueError("Placeholder SVG belum terisi.")
            if name.startswith("on"):
                raise ValueError("Event handler tidak diizinkan.")
            if name in {"href", "{http://www.w3.org/1999/xlink}href"}:
                if not value.startswith("#"):
                    raise ValueError("Referensi eksternal tidak diizinkan.")
                references.add(value[1:])
            references.update(re.findall(r"url\(#([^)]+)\)", value))

    missing = (REQUIRED_IDS | references) - ids
    if missing:
        raise ValueError("Elemen atau referensi hilang: " + ", ".join(sorted(missing)))


if __name__ == "__main__":
    path = sys.argv[1]
    try:
        if path == "-":
            source = sys.stdin.buffer.read().decode("utf-8")
        else:
            source = Path(path).read_text("utf-8")
        validate(source)
    except (OSError, ValueError, ET.ParseError) as error:
        sys.exit(f"SVG tidak valid: {error}")
    print(f"SVG valid: {path}")
