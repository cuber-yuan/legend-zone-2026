"""Restore a playable position from authoritative match records."""

from copy import deepcopy

from .game_state import snapshot
from .games import create_judge, get_game
from .util import parse_json


def restore(game, data):
    frame = data["frame"]
    history, displays = data["history"], data["displays"]
    initdata = None
    if game.kind != "board":
        if not displays:
            raise ValueError("Replay data is incomplete.")
        first = displays[0]
        if game.kind == "snake":
            initdata = first
        else:
            if not isinstance(first, dict) or not all(key in first for key in ("brick", "water", "steel")):
                raise ValueError("Replay data is incomplete.")
            initdata = {key + "field": first[key] for key in ("brick", "water", "steel")}
    judge = create_judge(game.slug, initdata)
    initial = {"board": deepcopy(judge.board), "side": judge.side} if game.kind == "board" else judge.initial()
    requests = None if game.kind == "board" else [[initial["content"][str(side)]] for side in range(2)]
    responses = [[], []]
    state = snapshot(judge, game)
    events = []
    for index in range(frame):
        if judge.winner is not None:
            raise ValueError("This position has already finished.")
        if game.kind == "board":
            move = history[index]
            before = deepcopy(judge.history)
            outcome = judge.apply(move)
            event = {"input": {"action": move, "move_history": before}, "stdout": {"winner": outcome, "move_history": deepcopy(judge.history)}}
        else:
            display = displays[index + 1]
            actions = {str(side): {"response": {"direction": display[str(side)]} if game.kind == "snake" else display[str(side)]} for side in range(2)}
            output = judge.step(actions)
            event = {"input": actions, "stdout": output}
            for side in range(2):
                responses[side].append(deepcopy(actions[str(side)]["response"]))
                if output["command"] != "finish":
                    requests[side].append(deepcopy(output["content"][str(side)]))
        state = snapshot(judge, game, state)
        events.append(event)
    if judge.winner is not None or frame >= game.max_turns:
        raise ValueError("This position has already finished.")
    return judge, initial, requests, responses, state, events


def load(runtime, game_value, source):
    game = get_game(game_value)
    row = runtime.db.one("SELECT game,move_history,displays FROM matches WHERE id=?", (source["match_id"],))
    if not row or row["game"] != game.name:
        raise ValueError("Source match not found or belongs to another game.")
    with runtime.lock:
        job = runtime.jobs.get(source["match_id"])
        view = job.view() if job else None
    history = view["move_history"] if view else parse_json(row["move_history"], [])
    displays = view["displays"] if view else parse_json(row["displays"], [])
    frame = source["frame"]
    maximum = len(history) if game.kind == "board" else len(displays) - 1
    if not 0 <= frame <= maximum:
        raise ValueError("Replay position is unavailable.")
    data = {"match_id": source["match_id"], "frame": frame, "history": deepcopy(history[:frame]), "displays": deepcopy(displays[:frame + 1])}
    try:
        restore(game, data)
    except (KeyError, IndexError, TypeError) as error:
        raise ValueError("Replay data is incomplete.") from error
    return data
