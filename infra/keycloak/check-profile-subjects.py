#!/usr/bin/env python3
"""Compare two complete, contemporaneous inventories without changing either system.

The CSV inputs must contain identity_id,identity_subject and keycloak_id columns,
respectively. The report contains identifiers only, never credentials or emails.
"""

import argparse
import csv
import sys


def read_rows(path, required):
    with open(path, encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source)
        if not reader.fieldnames or not set(required).issubset(reader.fieldnames):
            raise ValueError("Missing required CSV columns: " + ", ".join(required))
        result = []
        for number, row in enumerate(reader, 2):
            values = tuple((row.get(column) or "").strip() for column in required)
            if not all(values):
                raise ValueError(f"Empty required field on row {number}")
            result.append(values)
        return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("profiles", help="CSV with identity_id,identity_subject")
    parser.add_argument("keycloak", help="CSV with keycloak_id")
    args = parser.parse_args()
    try:
        profiles = read_rows(args.profiles, ("identity_id", "identity_subject"))
        accounts = {row[0] for row in read_rows(args.keycloak, ("keycloak_id",))}
        if not accounts:
            raise ValueError("Keycloak inventory is empty; refusing to produce a misleading report")
        writer = csv.writer(sys.stdout, lineterminator="\n")
        writer.writerow(("identity_id", "identity_subject", "finding"))
        for identity_id, subject in profiles:
            if subject not in accounts:
                writer.writerow((identity_id, subject, "NOT_IN_KEYCLOAK_INVENTORY"))
    except (OSError, UnicodeError, csv.Error, ValueError) as error:
        print(f"Inventory error: {error}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
