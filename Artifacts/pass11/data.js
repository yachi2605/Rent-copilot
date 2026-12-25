window.RENTPILOT_DEMO = {
  "scenarios": [
    {
      "id": "consistent",
      "title": "Apartment A",
      "subtitle": "Listing, message, and lease excerpt",
      "sources": [
        {
          "id": "listing-a",
          "kind": "listing",
          "text": "Fictional Chicago apartment. Monthly rent is $1200. Security deposit is $1200. Application fee is $35. Deposit due after an in-person tour."
        },
        {
          "id": "message-a",
          "kind": "message",
          "text": "Monthly rent is $1200. Security deposit is $1200. Application fee is $35. Deposit due after an in-person tour."
        },
        {
          "id": "lease-a",
          "kind": "lease",
          "text": "Fictional lease excerpt, page 2. Monthly rent is $1200. Security deposit is $1200. Application fee is $35. Deposit due after an in-person tour."
        }
      ],
      "comparisons": {
        "monthly_rent": {
          "status": "confirmed_agreement",
          "values": [
            "$1,200.00"
          ],
          "evidence": [
            {
              "source_id": "listing-a",
              "source_kind": "listing",
              "quote": "Monthly rent is $1200.",
              "value": "$1,200.00"
            },
            {
              "source_id": "message-a",
              "source_kind": "message",
              "quote": "Monthly rent is $1200.",
              "value": "$1,200.00"
            },
            {
              "source_id": "lease-a",
              "source_kind": "lease",
              "quote": "Monthly rent is $1200.",
              "value": "$1,200.00"
            }
          ]
        },
        "deposit_amount": {
          "status": "confirmed_agreement",
          "values": [
            "$1,200.00"
          ],
          "evidence": [
            {
              "source_id": "listing-a",
              "source_kind": "listing",
              "quote": "Security deposit is $1200.",
              "value": "$1,200.00"
            },
            {
              "source_id": "message-a",
              "source_kind": "message",
              "quote": "Security deposit is $1200.",
              "value": "$1,200.00"
            },
            {
              "source_id": "lease-a",
              "source_kind": "lease",
              "quote": "Security deposit is $1200.",
              "value": "$1,200.00"
            }
          ]
        },
        "application_fee": {
          "status": "confirmed_agreement",
          "values": [
            "$35.00"
          ],
          "evidence": [
            {
              "source_id": "listing-a",
              "source_kind": "listing",
              "quote": "Application fee is $35.",
              "value": "$35.00"
            },
            {
              "source_id": "message-a",
              "source_kind": "message",
              "quote": "Application fee is $35.",
              "value": "$35.00"
            },
            {
              "source_id": "lease-a",
              "source_kind": "lease",
              "quote": "Application fee is $35.",
              "value": "$35.00"
            }
          ]
        },
        "deposit_timing": {
          "status": "confirmed_agreement",
          "values": [
            "After tour"
          ],
          "evidence": [
            {
              "source_id": "listing-a",
              "source_kind": "listing",
              "quote": "Deposit due after an in-person tour.",
              "value": "After tour"
            },
            {
              "source_id": "message-a",
              "source_kind": "message",
              "quote": "Deposit due after an in-person tour.",
              "value": "After tour"
            },
            {
              "source_id": "lease-a",
              "source_kind": "lease",
              "quote": "Deposit due after an in-person tour.",
              "value": "After tour"
            }
          ]
        }
      },
      "costs": {
        "confirmed_monthly_rent": "$1,200.00",
        "confirmed_amounts_subtotal": "$2,435.00",
        "all_three_compared_amounts_known": true,
        "note": "Subtotal sums agreed rent, deposit and application-fee amounts only. It is not a total payable or first-month cash requirement; timing and other costs may be unknown."
      }
    },
    {
      "id": "conflicting_and_ambiguous",
      "title": "Sublet B",
      "subtitle": "Listing, message, and lease excerpt",
      "sources": [
        {
          "id": "listing-b",
          "kind": "listing",
          "text": "Fictional Chicago sublet. Monthly rent is $900. Security deposit is $900. Deposit due after an in-person tour. The address has not been independently verified."
        },
        {
          "id": "message-b",
          "kind": "message",
          "text": "Monthly rent is $950. Holding deposit amount has not been decided. Deposit due before an in-person tour. I have not confirmed landlord approval."
        },
        {
          "id": "lease-b",
          "kind": "lease",
          "text": "Fictional lease excerpt, page 10. Monthly rent is $950. The excerpt does not state a deposit amount or application fee."
        }
      ],
      "comparisons": {
        "monthly_rent": {
          "status": "discrepancy",
          "values": [
            "$900.00",
            "$950.00"
          ],
          "evidence": [
            {
              "source_id": "listing-b",
              "source_kind": "listing",
              "quote": "Monthly rent is $900.",
              "value": "$900.00"
            },
            {
              "source_id": "message-b",
              "source_kind": "message",
              "quote": "Monthly rent is $950.",
              "value": "$950.00"
            },
            {
              "source_id": "lease-b",
              "source_kind": "lease",
              "quote": "Monthly rent is $950.",
              "value": "$950.00"
            }
          ]
        },
        "deposit_amount": {
          "status": "unknown",
          "values": [
            "$900.00"
          ],
          "evidence": [
            {
              "source_id": "listing-b",
              "source_kind": "listing",
              "quote": "Security deposit is $900.",
              "value": "$900.00"
            }
          ]
        },
        "application_fee": {
          "status": "unknown",
          "values": [],
          "evidence": []
        },
        "deposit_timing": {
          "status": "discrepancy",
          "values": [
            "After tour",
            "Before tour"
          ],
          "evidence": [
            {
              "source_id": "listing-b",
              "source_kind": "listing",
              "quote": "Deposit due after an in-person tour.",
              "value": "After tour"
            },
            {
              "source_id": "message-b",
              "source_kind": "message",
              "quote": "Deposit due before an in-person tour.",
              "value": "Before tour"
            }
          ]
        }
      },
      "costs": {
        "confirmed_monthly_rent": null,
        "confirmed_amounts_subtotal": null,
        "all_three_compared_amounts_known": false,
        "note": "Subtotal sums agreed rent, deposit and application-fee amounts only. It is not a total payable or first-month cash requirement; timing and other costs may be unknown."
      }
    }
  ]
};
