#!/usr/bin/env python3
"""Local-only helper for one authenticated Garmin FIT research comparison.

Does not store or print Garmin IDs, tokens, reference measurements or decoded
FIT. It locates exactly one existing activity from an in-memory D1 backup.
Reference values remain in a private local JSON file outside the repository.
"""
import argparse
import getpass
import json
import re
import sqlite3
import sys
import subprocess
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ENDPOINT = "https://vinterpuls-garmin.gustav-angermark.workers.dev/research/fit-metrics-verify"
LAB_ENDPOINT = "https://vinterpuls-fit-research.gustav-angermark.workers.dev/research/fit-metrics-verify"
ALLOWED_ORIGIN = "https://gangermark.github.io"
VERSION_HEADER = "Cloudflare-Workers-Version-Overrides"
BACKUP_DIR = Path.home() / "vinterpuls-backups"


def die(message):
    raise SystemExit("STOPP: " + message)


def latest_backup():
    candidates = sorted(BACKUP_DIR.glob("vinterpuls-training-*.sql"))
    if not candidates:
        die("Hittar ingen lokal D1-säkerhetskopia.")
    return candidates[-1]


def resolve_activity(backup, date, title):
    db = sqlite3.connect(":memory:")
    try:
        db.executescript(backup.read_text())
        if db.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
            die("Databasbackupen har inte godkänd integritet.")
        rows = db.execute(
            "SELECT garmin_id FROM activities "
            "WHERE activity_type='running' AND activity_date=? AND title LIKE ?",
            (date, "%" + title + "%"),
        ).fetchall()
        if len(rows) != 1:
            die("Aktiviteten är inte entydig i säkerhetskopian.")
        activity_id = str(rows[0][0])
        if not re.fullmatch(r"[1-9][0-9]{0,24}", activity_id):
            die("Aktiviteten har ogiltigt Garmin-ID.")
        return activity_id
    finally:
        db.close()


def load_reference(path):
    if not path.is_file():
        die("Referensfilen saknas.")
    data = json.loads(path.read_text())
    rows = data.get("intervals") if isinstance(data, dict) else None
    if not isinstance(rows, list) or not (1 <= len(rows) <= 20):
        die("Referensfilen måste ha mellan 1 och 20 intervaller.")
    for row in rows:
        if not isinstance(row, dict):
            die("Ogiltig referensfil.")
        for field in ("paceSecondsPerKm", "averageHeartRate", "timerSeconds"):
            value = row.get(field)
            if not isinstance(value, (int, float)) or isinstance(value, bool):
                die("Ogiltigt referensvärde.")
    return rows


def call(activity_id, reference, token, version, lab=False):
    query = urllib.parse.urlencode({"activityId": activity_id})
    body = json.dumps({"intervals": reference}, separators=(",", ":")).encode("utf-8")
    headers = {
        "User-Agent": "Vinterpuls-FIT-Research/1.1",
        "Authorization": "Bearer " + token,
        "Origin": ALLOWED_ORIGIN,
        "Content-Type": "application/json",
    }
    if version and not lab:
        headers[VERSION_HEADER] = 'vinterpuls-garmin="' + version + '"'
    endpoint = LAB_ENDPOINT if lab else ENDPOINT
    request = urllib.request.Request(
        endpoint + "?" + query, data=body, headers=headers, method="POST"
    )
    try:
        with urllib.request.urlopen(request, timeout=45) as response:
            status = response.status
            result = json.load(response)
    except urllib.error.HTTPError as error:
        die("HTTP " + str(error.code) + " – kontrollera version, flagga och anslutningskod.")
    except (TimeoutError, urllib.error.URLError):
        die("Nätverksanropet misslyckades.")
    if status != 200 or not result.get("available"):
        die("Garmin-data kunde inte jämföras: " + str(result.get("reason", "okänd orsak")))
    if result.get("status") != "compared":
        die("FIT-intervallerna saknar säker koppling eller antal stämmer inte.")
    safe_fields = ("interval", "paceDeltaSeconds", "heartRateDeltaBpm",
                   "timerDeltaSeconds", "withinTolerance")
    print("NUMERISK VERIFIERING")
    for item in result.get("intervals", []):
        safe = {name: item.get(name) for name in safe_fields}
        print(json.dumps(safe, ensure_ascii=False))
    print("Alla inom tolerans:", bool(result.get("allWithinTolerance")))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--date", required=True, help="YYYY-MM-DD")
    parser.add_argument("--title", required=True, help="Del av Garmin-aktivitetens titel")
    parser.add_argument("--reference", type=Path, required=True, help="Lokal JSON-fil")
    parser.add_argument("--version", help="Uppladdat 0%%-forskningsversions-ID")
    parser.add_argument("--lab", action="store_true", help="Använd separat read-only Cloudflare-forsknings-Worker")
    parser.add_argument("--keychain", action="store_true", help="Läs lokal anslutningskod från macOS Keychain")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true", help="Endast lokal verifiering")
    mode.add_argument("--run", action="store_true", help="Jämför via autentiserad HTTPS")
    args = parser.parse_args()
    if not re.fullmatch(r"20[0-9]{2}-[0-9]{2}-[0-9]{2}", args.date):
        die("Ogiltigt datum.")
    backup = latest_backup()
    activity_id = resolve_activity(backup, args.date, args.title)
    reference = load_reference(args.reference)
    print("Lokal D1-backup och referensfil: OK")
    print("Antal referensintervaller:", len(reference))
    if args.check:
        print("Inga nätverksanrop utfördes.")
        return
    if args.lab and args.version:
        die("Ange inte ett versions-ID när separat testmiljö används.")
    if not args.lab and (not args.version or not re.fullmatch(
        r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}", args.version, re.I
    )):
        die("Ange exakt versions-ID från Wrangler-upload.")
    if args.keychain:
        if sys.platform != "darwin":
            die("Keychain stöds bara på macOS.")
        found = subprocess.run(
            ["/usr/bin/security", "find-generic-password", "-s", "vinterpuls-research-client", "-w"],
            capture_output=True, text=True, check=False
        )
        if found.returncode != 0:
            die("Ingen anslutningskod hittades i macOS Keychain.")
        token = found.stdout.strip()
    else:
        token = getpass.getpass("Vinterpuls anslutningskod (dold): ")
    if not token:
        die("Anslutningskod saknas.")
    call(activity_id, reference, token, args.version, lab=args.lab)


if __name__ == "__main__":
    main()
