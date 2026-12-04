#!/usr/bin/env python3
"""Helper script for the add-deal skill: list local cards and validate deals."""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
BANKS_DIR = ROOT / "assets" / "banks"
DEALS_PATH = ROOT / "assets" / "deals.json"
DIST_DIR = ROOT / "dist"
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
VALID_SOURCE_TYPES = {"bank", "organization"}
VALID_MANUAL_STATUSES = {"", "registered", "completed"}
REQUIRED_FIELDS = ("id", "source", "source_type", "title", "highlight")


def load_local_cards() -> tuple[list[dict[str, str]], set[str]]:
    records: list[dict[str, str]] = []
    card_refs: set[str] = set()

    for data_path in sorted(BANKS_DIR.rglob("data.json")):
        bank_key = data_path.parent.name
        payload = json.loads(data_path.read_text(encoding="utf-8-sig"))
        bank = payload.get("bank", {})
        for card in payload.get("cards", []):
            name = str(card.get("name", "")).strip()
            if not name:
                continue
            ref = f"{bank_key}/{name}"
            card_refs.add(ref)
            records.append(
                {
                    "ref": ref,
                    "bank_native": str(bank.get("native_name", "")).strip(),
                    "region": str(bank.get("region", "")).strip(),
                    "organization": str(card.get("organization", "")).strip(),
                    "type": str(card.get("type", "")).strip(),
                    "tier": str(card.get("tier", "")).strip(),
                    "bin": str(card.get("bin", "")).strip(),
                    "status": str(card.get("status", "active")).strip(),
                }
            )
    return records, card_refs


def cmd_list_cards() -> int:
    records, _ = load_local_cards()
    for item in records:
        print(
            f"{item['ref']} | bank={item['bank_native']} | region={item['region']} "
            f"| org={item['organization']} | type={item['type']} | tier={item['tier']} "
            f"| bin={item['bin']} | status={item['status']}"
        )
    print(f"\nTotal local cards: {len(records)}")
    return 0


def cmd_verify() -> int:
    _, card_refs = load_local_cards()
    if not DEALS_PATH.is_file():
        print(f"ERROR: Missing {DEALS_PATH}", file=sys.stderr)
        return 1

    payload = json.loads(DEALS_PATH.read_text(encoding="utf-8"))
    items = payload.get("items")
    if not isinstance(items, list):
        print("ERROR: assets/deals.json must contain an 'items' array", file=sys.stderr)
        return 1

    errors: list[str] = []
    seen_ids: set[str] = set()

    for idx, deal in enumerate(items, start=1):
        deal_id = str(deal.get("id", "")).strip()
        label = deal_id or f"item#{idx}"

        for field in REQUIRED_FIELDS:
            if not str(deal.get(field, "")).strip():
                errors.append(f"[{label}] missing required field '{field}'")

        if deal_id:
            if deal_id in seen_ids:
                errors.append(f"[{label}] duplicate id")
            seen_ids.add(deal_id)

        source_type = str(deal.get("source_type", "")).strip()
        if source_type and source_type not in VALID_SOURCE_TYPES:
            errors.append(
                f"[{label}] invalid source_type '{source_type}' (expected bank or organization)"
            )

        for date_field in ("start_date", "end_date"):
            date_val = str(deal.get(date_field, "")).strip()
            if date_val and not DATE_RE.match(date_val):
                errors.append(
                    f"[{label}] invalid {date_field} '{date_val}' (expected YYYY-MM-DD)"
                )

        manual_status = str(deal.get("status", "")).strip().lower()
        if manual_status not in VALID_MANUAL_STATUSES:
            errors.append(
                f"[{label}] invalid status '{manual_status}' (expected '', 'registered', or 'completed')"
            )

        for ref in deal.get("cards", []):
            if ref not in card_refs:
                errors.append(f"[{label}] unmatched local card ref '{ref}'")

        doc_rel = str(deal.get("doc", "")).strip()
        if doc_rel:
            doc_dist = DIST_DIR / doc_rel
            if not doc_dist.is_file():
                errors.append(
                    f"[{label}] compiled doc not found at '{doc_dist}' (run python3 build.py deploy)"
                )

    if errors:
        print("Validation FAILED:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print(f"Validation OK: {len(items)} deals verified, all card bindings and docs valid.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate deals and list local cards.")
    parser.add_argument("--list-cards", action="store_true", help="List all local cards.")
    parser.add_argument("--verify", action="store_true", help="Validate assets/deals.json and dist docs.")
    args = parser.parse_args()

    if not args.list_cards and not args.verify:
        args.verify = True

    rc = 0
    if args.list_cards:
        rc = cmd_list_cards() or rc
    if args.verify:
        rc = cmd_verify() or rc
    return rc


if __name__ == "__main__":
    raise SystemExit(main())
