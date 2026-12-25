"""Build a browser-only demo from the fictional Pass 10 sources and results."""

import json
from pathlib import Path


ROOT = Path(__file__).resolve().parent
PASS10 = ROOT.parent / "pass10"
fixtures = json.loads((PASS10 / "fixtures.json").read_text())
results = json.loads((PASS10 / "demo_results.json").read_text())

scenarios = []
for key, title, subtitle in (
    ("consistent", "Apartment A", "Listing, message, and lease excerpt"),
    ("conflicting_and_ambiguous", "Sublet B", "Listing, message, and lease excerpt"),
):
    source_list = fixtures[key]["sources"]
    comparison = results[key]["comparisons"]
    for field in comparison.values():
        for evidence in field["evidence"]:
            source = next(source for source in source_list if source["id"] == evidence["source_id"])
            if evidence["quote"] not in source["text"]:
                raise ValueError("Evidence quote must match fictional source text exactly")
    scenarios.append({
        "id": key,
        "title": title,
        "subtitle": subtitle,
        "sources": source_list,
        "comparisons": comparison,
        "costs": results[key]["costs"],
    })

output = "window.RENTPILOT_DEMO = " + json.dumps({"scenarios": scenarios}, indent=2) + ";\n"
(ROOT / "data.js").write_text(output)
