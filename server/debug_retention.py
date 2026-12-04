"""Remove expired Debug data without rewriting match records."""

from datetime import datetime, timedelta, timezone
from time import sleep

BATCH_SIZE = 4
EXPIRED = """
    FROM match_debug_sessions AS debug
    JOIN matches AS m ON m.id = debug.match_id
    WHERE m.status = 'finished'
      AND julianday(m.finished_at) < julianday(?)
"""


def prune_debug(db, days, *, dry_run=False):
    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat(timespec="seconds")
    if dry_run:
        counts = db.one(
            "SELECT count(*) AS sessions, coalesce(sum(("
            "SELECT count(*) FROM match_debug_events WHERE match_id = debug.match_id"
            ")), 0) AS events " + EXPIRED,
            (cutoff,),
        )
        return cutoff, counts["sessions"], counts["events"]

    sessions = events = 0
    after = None
    while True:
        with db.connect(write=True) as conn:
            batch = conn.execute(
                "SELECT debug.match_id " + EXPIRED
                + " AND (? IS NULL OR debug.match_id > ?)"
                + " ORDER BY debug.match_id LIMIT ?",
                (cutoff, after, after, BATCH_SIZE),
            ).fetchall()
            if not batch:
                return cutoff, sessions, events
            events += conn.executemany(
                "DELETE FROM match_debug_events WHERE match_id = ?", batch
            ).rowcount
            sessions += conn.executemany(
                "DELETE FROM match_debug_sessions WHERE match_id = ?", batch
            ).rowcount
            after = batch[-1]["match_id"]
        sleep(0.05)
