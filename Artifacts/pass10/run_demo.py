"""Run the evidence-first prototype with fictional, mocked extraction only."""
from __future__ import annotations

import json
from pathlib import Path

from decision_prototype import Candidate, Source, compare

HERE = Path(__file__).resolve().parent


class FixtureExtractor:
    def __init__(self, candidates: list[dict]):
        self.candidates = [Candidate(**item) for item in candidates]

    def extract(self, source: Source) -> list[Candidate]:
        return [item for item in self.candidates if item.source_id == source.id]


def main() -> None:
    fixtures = json.loads((HERE / "fixtures.json").read_text())
    results = {}
    for name, fixture in fixtures.items():
        sources = [Source(**item) for item in fixture["sources"]]
        results[name] = compare(sources, FixtureExtractor(fixture["mock_extractions"]))
    (HERE / "demo_results.json").write_text(json.dumps(results, indent=2) + "\n")
    for name, result in results.items():
        print(name, {field: row["status"] for field, row in result["comparisons"].items()}, result["costs"])


if __name__ == "__main__":
    main()
