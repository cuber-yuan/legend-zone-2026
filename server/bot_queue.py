"""A bounded, in-process FIFO for administrator-requested Bot matches."""

import json
import logging
import random
from zipfile import ZIP_DEFLATED, ZipFile
from collections import OrderedDict
from copy import deepcopy
from threading import Lock, Thread

from .bots import LATEST, list_bots
from .games import get_game
from .util import now

log = logging.getLogger(__name__)
TERMINAL = {"completed", "failed", "stopped"}


class ZipOutput:
    """Collect only the bytes produced since the previous drain."""

    def __init__(self):
        self.buffer = bytearray()

    def write(self, data):
        self.buffer.extend(data)
        return len(data)

    def flush(self):
        pass

    def drain(self):
        data = bytes(self.buffer)
        self.buffer.clear()
        return data


class QueueConflict(ValueError):
    pass


class MatchCapacityError(ValueError):
    pass


class BotMatchQueue:
    def __init__(self, matches):
        self.matches = matches
        self.lock = Lock()
        self.batches = OrderedDict()
        self.thread = None

    def lookup(self, bot_id):
        bot = self.matches.db.one(LATEST + " AND b.id=?", (bot_id,))
        if not bot:
            raise ValueError("Bot not found or has no versions.")
        get_game(bot["game"])
        return {
            "id": bot["id"],
            "name": bot["bot_name"],
            "game": bot["game"],
            "version": bot["version_number"],
            "opponents": len(self._opponents(bot)),
            "versions": self.matches.db.all("SELECT version_number FROM bot_versions WHERE bot_id=? ORDER BY version_number DESC", (bot_id,)),
        }

    def _opponents(self, bot):
        return [
            item
            for item in list_bots(self.matches.db, bot["game"])
            if item["id"] != bot["id"]
        ]

    def enqueue(self, bot_id, count, request_id, opponent_id=None, version=None, opponent_version=None):
        opponent_id = (opponent_id or "").strip() or None
        if type(count) is not int or not 1 <= count <= 100:
            raise ValueError("Choose between 1 and 100 matches.")
        with self.lock:
            if request_id in self.batches:
                existing = self.batches[request_id]
                if (
                    existing["bot_id"] != bot_id
                    or existing["total"] != count
                    or existing.get("opponent_id") != opponent_id
                    or existing["requested_version"] != version
                    or existing["requested_opponent_version"] != opponent_version
                ):
                    raise QueueConflict(
                        "This request ID was already used for another batch."
                    )
                return deepcopy(existing)
            if self.matches.stopping.is_set():
                raise QueueConflict("The server is shutting down.")
            if (
                sum(item["status"] not in TERMINAL for item in self.batches.values())
                >= 10
            ):
                raise QueueConflict(
                    "The batch queue is full. Wait for a batch to finish."
                )
            bot = self.lookup(bot_id)
            opponent = self.lookup(opponent_id) if opponent_id else None
            for selected, number in ((bot, version), (opponent, opponent_version)):
                if number is not None and (type(number) is not int or not selected or number not in [v['version_number'] for v in selected['versions']]):
                    raise ValueError("Invalid version number.")
            if opponent and opponent["game"] != bot["game"]:
                raise ValueError("Both Bots must belong to the same game.")
            if not opponent and not bot["opponents"]:
                raise ValueError("This game has no other Bots available as opponents.")
            batch = {
                "id": request_id,
                "bot_id": bot_id,
                "bot_name": bot["name"],
                "requested_version": version,
                "requested_opponent_version": opponent_version,
                "version": version if version is not None else bot["version"],
                "opponent_version": (
                    opponent_version if opponent_version is not None
                    else opponent["version"] if opponent else None
                ),
                "opponent_id": opponent_id,
                "opponent_name": opponent["name"] if opponent else None,
                "game": bot["game"],
                "total": count,
                "completed": 0,
                "rated": 0,
                "skipped": 0,
                "wins": 0,
                "losses": 0,
                "draws": 0,
                "excluded": 0,
                "status": "queued",
                "current_match": None,
                "current_primary_seat": None,
                "last_match": None,
                "completed_matches": [],
                "error": None,
                "created_at": now(),
            }
            self.batches[request_id] = batch
            while len(self.batches) > 50:
                removable = next(
                    key
                    for key, item in self.batches.items()
                    if item["status"] in TERMINAL
                )
                del self.batches[removable]
            return deepcopy(batch)

    def listing(self):
        with self.lock:
            return deepcopy(list(self.batches.values()))

    def get(self, batch_id):
        with self.lock:
            return deepcopy(self.batches.get(batch_id))

    def export_records(self, batch):
        yield {"type": "batch", "id": batch["id"], "game": batch["game"],
               "status": batch["status"], "match_count": batch["completed"]}
        for match_id in batch["completed_matches"]:
            with self.matches.db.connect() as conn:
                conn.execute("BEGIN")
                players = conn.execute(
                    "SELECT seat,bot_id_snapshot AS bot_id,player_name AS name,"
                    "version_number_snapshot AS version FROM match_players "
                    "WHERE match_id=? ORDER BY seat", (match_id,),
                ).fetchall()
                session = conn.execute(
                    "SELECT status,truncated,incomplete FROM match_debug_sessions WHERE match_id=?",
                    (match_id,),
                ).fetchone()
                events = conn.execute(
                    "SELECT sequence,turn_index,actor,status,payload FROM match_debug_events "
                    "WHERE match_id=? AND actor IN ('player_1','player_2') ORDER BY sequence",
                    (match_id,),
                ).fetchall()
            yield {"type": "match", "match_id": match_id,
                   "players": [dict(player) for player in players],
                   "debug_available": bool(events),
                   "debug": dict(session) if session else None}
            for event in events:
                payload = json.loads(event["payload"])
                yield {
                    "type": "turn",
                    "match_id": match_id,
                    "turn": event["turn_index"],
                    "sequence": event["sequence"],
                    "seat": int(event["actor"][-1]),
                    "status": event["status"],
                    "input": payload.get("input"),
                    "stdout": payload.get("stdout"),
                    "stderr": payload.get("stderr"),
                    "truncated_fields": payload.get("truncated_fields", []),
                }

    def export_zip(self, batch):
        output = ZipOutput()
        with ZipFile(output, "w", compression=ZIP_DEFLATED) as archive:
            for record in self.export_records(batch):
                kind = record["type"]
                if kind == "batch":
                    metadata = "batch.json"
                elif kind == "match":
                    metadata = f'{record["match_id"]}/match.json'
                else:
                    prefix = (
                        f'{record["match_id"]}/turn-{record["turn"]:03d}/'
                        f'seat-{record["seat"]}-{record["sequence"]:04d}'
                    )
                    for field, suffix in (
                        ("input", "stdin.txt"), ("stdout", "stdout.txt"), ("stderr", "stderr.txt")
                    ):
                        content = record.pop(field)
                        if content is not None:
                            archive.writestr(f"{prefix}.{suffix}", content)
                    metadata = f"{prefix}.json"
                archive.writestr(metadata, json.dumps(record, ensure_ascii=False, indent=2))
                yield output.drain()
        yield output.drain()

    def has_pending(self, game):
        with self.lock:
            return any(
                item["game"] == game and item["status"] not in TERMINAL
                for item in self.batches.values()
            )

    def step(self):
        # Only this coordinator advances batches; API readers share the small lock.
        with self.lock:
            batch = next(
                (
                    item
                    for item in self.batches.values()
                    if item["status"] not in TERMINAL
                ),
                None,
            )
            if not batch or self.matches.stopping.is_set():
                return
            match_id = batch["current_match"]
        if match_id:
            with self.matches.lock:
                if match_id in self.matches.jobs:
                    return
            row = self.matches.db.one(
                "SELECT status,rating_status,winner,termination_reason FROM matches WHERE id=?",
                (match_id,),
            )
            with self.lock:
                if (
                    not row
                    or row["status"] != "finished"
                    or row["rating_status"] not in ("applied", "skipped")
                ):
                    batch["status"] = "failed"
                    batch["error"] = (
                        "Match storage or rating settlement requires review. Remaining matches were stopped."
                    )
                    return
                batch["completed"] += 1
                batch["completed_matches"].append(match_id)
                batch["rated" if row["rating_status"] == "applied" else "skipped"] += 1
                if row["termination_reason"] in ("server_error", "unsupported") or row[
                    "winner"
                ] not in (-1, 0, 1):
                    batch["excluded"] += 1
                else:
                    outcome = (
                        "draws"
                        if row["winner"] == -1
                        else "wins"
                        if row["winner"] == batch["current_primary_seat"]
                        else "losses"
                    )
                    batch[outcome] += 1
                batch["last_match"] = match_id
                batch["current_match"] = None
                batch["current_primary_seat"] = None
                if batch["completed"] == batch["total"]:
                    batch["status"] = "completed"
                    return
        bot = self.lookup(batch["bot_id"])
        if bot["game"] != batch["game"]:
            raise ValueError("The selected Bot no longer belongs to this game.")
        if batch.get("opponent_id"):
            opponent = self.lookup(batch["opponent_id"])
            if opponent["game"] != batch["game"]:
                raise ValueError("Both Bots must belong to the same game.")
        else:
            opponents = self._opponents({"id": bot["id"], "game": bot["game"]})
            if not opponents:
                raise ValueError("No opponents remain for this game.")
            opponent = random.choice(opponents)
        primary = {"type": "bot", "bot_id": bot["id"], "version": batch.get("version")}
        players = [
            primary,
            {"type": "bot", "bot_id": opponent["id"], "version": batch.get("opponent_version")},
        ]
        random.shuffle(players)
        primary_seat = next(
            index for index, player in enumerate(players) if player is primary
        )
        try:
            match_id = self.matches.create(bot["game"], players)
        except MatchCapacityError:
            return  # Respect the shared 32-match capacity, and retry next tick.
        with self.lock:
            batch["current_match"] = match_id
            batch["current_primary_seat"] = primary_seat
            batch["status"] = "running"

    def _run(self):
        while not self.matches.stopping.is_set():
            try:
                self.step()
            except Exception as error:
                log.exception("Administrator Bot batch failed")
                with self.lock:
                    batch = next(
                        (
                            item
                            for item in self.batches.values()
                            if item["status"] not in TERMINAL
                        ),
                        None,
                    )
                    if batch:
                        batch["status"] = "failed"
                        batch["error"] = (
                            str(error)
                            if isinstance(error, ValueError)
                            else "Unable to continue this batch. Check the server logs."
                        )
            if self.matches.stopping.wait(1):
                break
        with self.lock:
            for batch in self.batches.values():
                if batch["status"] not in TERMINAL:
                    batch["status"] = "stopped"
                    batch["error"] = (
                        "The server stopped. Unstarted matches were discarded."
                    )

    def start(self):
        self.thread = Thread(target=self._run, name="bot-batch", daemon=True)
        self.thread.start()

    def close(self):
        if self.thread:
            self.thread.join(timeout=2)
