"""No-network regression tests for evidence validation and deterministic comparison."""
from __future__ import annotations

import json
import unittest
from pathlib import Path

from decision_prototype import Candidate, Source, compare

HERE = Path(__file__).resolve().parent
FIXTURES = json.loads((HERE / "fixtures.json").read_text())


class MockExtractor:
    def __init__(self, proposed):
        self.proposed = [Candidate(**item) for item in proposed]

    def extract(self, source):
        return [item for item in self.proposed if item.source_id == source.id]


def run_fixture(name):
    item = FIXTURES[name]
    return compare([Source(**source) for source in item["sources"]], MockExtractor(item["mock_extractions"]))


class DecisionPrototypeTests(unittest.TestCase):
    def test_agreement_requires_lease_and_calculates_only_agreed_amounts(self):
        result = run_fixture("consistent")
        self.assertTrue(all(row["status"] == "confirmed_agreement" for row in result["comparisons"].values()))
        self.assertEqual(result["costs"]["confirmed_amounts_subtotal"], "$2,435.00")
        self.assertTrue(result["costs"]["all_three_compared_amounts_known"])
        self.assertNotIn("first_month_total", result["costs"])
        self.assertEqual(result["listing_safety"], "not_verified")
        self.assertEqual(result["rejected_candidate_count"], 0)
        self.assertEqual(result["comparisons"]["monthly_rent"]["evidence"][0]["quote"], "Monthly rent is $1200.")

    def test_invented_deposit_and_unsupported_scam_verdict_never_appear(self):
        result = run_fixture("conflicting_and_ambiguous")
        serialized = json.dumps(result)
        self.assertNotIn("$200", serialized)
        self.assertNotIn("likely_scam", serialized)
        self.assertNotIn("scam_verdict", serialized)
        self.assertEqual(result["rejected_candidate_count"], 2)
        self.assertEqual(result["comparisons"]["deposit_amount"]["status"], "unknown")
        self.assertEqual(result["comparisons"]["deposit_amount"]["values"], ["$900.00"])
        self.assertIsNone(result["costs"]["confirmed_amounts_subtotal"])
        self.assertEqual(result["listing_safety"], "not_verified")

    def test_conflicts_are_deterministic_even_when_lease_matches_message(self):
        result = run_fixture("conflicting_and_ambiguous")
        self.assertEqual(result["comparisons"]["monthly_rent"]["status"], "discrepancy")
        self.assertEqual(result["comparisons"]["monthly_rent"]["values"], ["$900.00", "$950.00"])
        self.assertEqual(result["comparisons"]["deposit_timing"]["status"], "discrepancy")
        self.assertEqual(result["comparisons"]["application_fee"]["status"], "unknown")

    def test_same_listing_and_message_without_lease_is_still_unknown(self):
        sources = [
            Source("listing", "listing", "Monthly rent is $900."),
            Source("message", "message", "Monthly rent is $900."),
        ]
        proposed = [
            {"source_id": source.id, "field": "monthly_rent", "value": "$900", "quote": source.text}
            for source in sources
        ]
        result = compare(sources, MockExtractor(proposed))
        self.assertEqual(result["comparisons"]["monthly_rent"]["status"], "unknown")
        self.assertIsNone(result["costs"]["confirmed_monthly_rent"])

    def test_exact_quote_and_parsed_value_are_both_required(self):
        source = Source("lease", "lease", "Security deposit is $900. Monthly rent is $950.")
        proposed = [
            {"source_id": "lease", "field": "deposit_amount", "value": "$200", "quote": "Security deposit is $900."},
            {"source_id": "lease", "field": "deposit_amount", "value": "$900", "quote": "Deposit is $900."},
            {"source_id": "lease", "field": "deposit_amount", "value": "$900", "quote": source.text},
            {"source_id": "other", "field": "deposit_amount", "value": "$900", "quote": "Security deposit is $900."},
        ]
        # The source-ID mismatch is tested separately because a per-source
        # extractor normally cannot return candidates for a different source.
        class IncludesWrongSource(MockExtractor):
            def extract(self, _source):
                return self.proposed

        result = compare([source], IncludesWrongSource(proposed))
        self.assertEqual(result["rejected_candidate_count"], 4)
        self.assertEqual(result["comparisons"]["deposit_amount"]["status"], "unknown")
        self.assertEqual(result["comparisons"]["deposit_amount"]["values"], [])

    def test_matching_text_never_changes_safety_status(self):
        result = run_fixture("consistent")
        self.assertEqual(result["listing_safety"], "not_verified")
        self.assertIn("does not verify a listing", result["scope_note"])

    def test_negated_or_conditional_amount_is_not_treated_as_agreed(self):
        sources = [
            Source("listing", "listing", "Monthly rent is not $900."),
            Source("lease", "lease", "Deposit might be $200 after approval."),
        ]
        proposed = [
            {"source_id": "listing", "field": "monthly_rent", "value": "$900", "quote": sources[0].text},
            {"source_id": "lease", "field": "deposit_amount", "value": "$200", "quote": sources[1].text},
        ]
        result = compare(sources, MockExtractor(proposed))
        self.assertEqual(result["rejected_candidate_count"], 2)
        self.assertEqual(result["comparisons"]["monthly_rent"]["values"], [])
        self.assertEqual(result["comparisons"]["deposit_amount"]["values"], [])

    def test_malformed_extractor_value_is_rejected(self):
        source = Source("lease", "lease", "Monthly rent is $900.")

        class MalformedExtractor:
            def extract(self, _source):
                return [Candidate("lease", "monthly_rent", 900, source.text)]

        result = compare([source], MalformedExtractor())
        self.assertEqual(result["rejected_candidate_count"], 1)
        self.assertEqual(result["comparisons"]["monthly_rent"]["status"], "unknown")


if __name__ == "__main__":
    unittest.main()
