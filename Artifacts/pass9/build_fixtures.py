"""Build the two entirely fictional Pass 9 PDFs. No network or provider access."""
from __future__ import annotations

import json
from pathlib import Path

import fitz

HERE = Path(__file__).resolve().parent
manifest = json.loads((HERE / "fixtures.json").read_text())
for lease in manifest["leases"]:
    document = fitz.open()
    for number, source in enumerate(lease["pages"], 1):
        page = document.new_page()
        filler = "\n".join(
            f"Fictional routine maintenance record {number}.{index}: request details are recorded in writing."
            for index in range(lease.get("repeat_filler_per_page", 0))
        )
        text = source + ("\n" + filler if filler else "")
        remaining = page.insert_textbox(fitz.Rect(36, 36, 576, 750), text, fontsize=8, lineheight=1.15)
        if remaining < 0:
            raise ValueError(f"Fixture {lease['id']} page {number} did not fit")
    path = HERE / f"{lease['id']}.pdf"
    document.save(path)
    document.close()
    print(f"{path.name}: {len(lease['pages'])} pages, {path.stat().st_size} bytes")
