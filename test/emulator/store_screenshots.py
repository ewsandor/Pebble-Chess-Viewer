#!/usr/bin/env python3
"""Capture verified store listing candidates from the dedicated capture build."""

import argparse
import hashlib
import json
import os
import re
import signal
import struct
import subprocess
import time
import zipfile
from pathlib import Path

import emulator_state
import warmup

SIZES = {
    "aplite": (144, 168), "basalt": (144, 168), "chalk": (180, 180),
    "diorite": (144, 168), "emery": (200, 228), "flint": (144, 168),
    "gabbro": (260, 260),
}
MONO = {"aplite", "diorite", "flint"}
PIECES = {piece: value for value, piece in enumerate(" PNBRQK  pnbrqk")}

# Positions are from Kasparov vs Topalov, Wijk aan Zee 1999, and
# Carlsen vs Anand, Chennai 2013 (world championship game 5).
# Player handles are fictional.
SCENES = (
    dict(name="01-default", theme=0, mode=0, opponent="Magnus123",
         fen="r1bQk2r/p1b2ppp/2p1p3/8/2P5/P1N1P3/1P4PP/2KR1B1R b kq - 0 15",
         last=("d3", "d8"), flags=2 | 8, moves="14. Nxc6 bxc6 15. Qxd8+"),
    dict(name="02-wood-clocks", theme=1, mode=2, opponent="KasparovGM",
         fen="b2r3r/k4p1p/p2q1np1/NppP4/3R1Q2/P4PPB/1PP4P/1K2R3 b - - 0 24",
         last=("d1", "d4"), flags=2, moves="23. exd5 Qd6 24. Rxd4"),
    dict(name="03-xboard-moves", theme=3, mode=1, opponent="KasparovGM",
         fen="b2r3r/k3Rp1p/p2q1np1/Np1P4/3p1Q2/P4PPB/1PP4P/1K6 b - - 1 25",
         last=("e1", "e7"), flags=2 | 8, moves="24. Rxd4 cxd4 25. Re7+"),
    dict(name="04-monochrome-ratings", theme=2, mode=3, opponent="AnandVishy",
         fen="8/4k3/2p1pR2/p1r3pb/3rP2p/PP6/1KB2RPP/8 w - - 7 35",
         last=("d8", "d4"), flags=1 | 2 | 128, moves="33. Kb2 Rd8 34. R1f2 Rd4"),
    dict(name="05-result", theme=0, mode=0, opponent="KasparovGM",
         fen="8/Q6p/6p1/5p2/5P2/2p3P1/3r3P/2K1k3 b - - 3 44",
         last=("a4", "a7"), flags=4, moves="43. Kc1 Rd2 44. Qa7",
         result="1-0"),
)


def board_bytes(fen):
    squares = []
    for row in fen.split()[0].split("/"):
        rank = []
        for piece in row:
            rank.extend([0] * int(piece) if piece.isdigit() else [PIECES[piece]])
        if len(rank) != 8:
            raise ValueError(f"Invalid FEN rank: {row}")
        squares.extend(rank)
    if len(squares) != 64:
        raise ValueError(f"Invalid FEN: {fen}")
    return bytes(squares[i] * 16 + squares[i + 1] for i in range(0, 64, 2))


def square(name):
    return (8 - int(name[1])) * 8 + ord(name[0]) - ord("a")


class Capture:
    def __init__(self, platform, pbw, output, skip_install=False):
        self.platform, self.pbw, self.output = platform, pbw, output
        self.skip_install = skip_install
        self.console = None
        self.qemu_was_running = None
        self.boot_baseline = 0
        with zipfile.ZipFile(pbw) as package:
            info = json.loads(package.read("appinfo.json"))
        if info["displayName"] != "Chess Viewer Store Capture":
            raise ValueError("Expected the dedicated store capture PBW")
        self.uuid, self.keys = info["uuid"], info["appKeys"]
        self.process = None
        self.log = None
        self.command_log = None
        self.status_mode = 0
        self.last_screen_digest = None

    def args(self, command, *args):
        return ["pebble", command, "--emulator", self.platform, "--vnc", *map(str, args)]

    def run(self, command, *args):
        cmd = self.args(command, *args)
        result = subprocess.run(cmd, text=True, stdout=self.command_log,
                                stderr=subprocess.STDOUT, timeout=120)
        self.command_log.flush()
        if result.returncode:
            raise RuntimeError(f"{command} failed; see {self.output / 'commands.log'}")

    def wait(self, pattern, offset=0, timeout=30):
        end = time.monotonic() + timeout
        path = self.output / "app.log"
        while time.monotonic() < end:
            text = path.read_bytes()[offset:].decode(errors="replace")
            if re.search(r"\b(ERROR|Crashed|HardFault|app fault|app crash)\b", text, re.I):
                raise RuntimeError(f"Watch error; see {path}")
            match = re.search(pattern, text)
            if match:
                return match
            if self.process.poll() is not None:
                raise RuntimeError(f"Install/log process exited; see {path}")
            time.sleep(0.1)
        raise TimeoutError(f"Watch did not report {pattern}; see {path}")

    def wait_for_screen(self, pattern, offset=0, timeout=30):
        if self.platform == "aplite":
            time.sleep(1)
            if self.process.poll() is not None:
                raise RuntimeError(f"Install/log process exited; see {self.output / 'app.log'}")
            return None
        return self.wait(pattern, offset, timeout)

    def mark(self):
        return (self.output / "app.log").stat().st_size

    def start(self, restart=False):
        self.output.mkdir(parents=True, exist_ok=True)
        if self.command_log is None or self.command_log.closed:
            self.command_log = (self.output / "commands.log").open("a" if restart else "w")
        ready = subprocess.run(
            self.args("repl"),
            input=("pebble.send_and_read(protocol.AppRunState("
                   "data=protocol.AppRunStateRequest()), protocol.AppRunState, "
                   "timeout=15); print('STORE_WATCH_READY')\n"),
            text=True, capture_output=True, timeout=120)
        self.command_log.write(ready.stdout + ready.stderr)
        self.command_log.flush()
        if ready.returncode or "STORE_WATCH_READY" not in ready.stdout.splitlines():
            raise RuntimeError(f"Watch not ready; see {self.output / 'commands.log'}")
        self.qemu_was_running = emulator_state.qemu_alive(self.platform)
        # A restart appends, so the first attempt's evidence is kept.
        self.console = emulator_state.ConsoleCapture(
            self.platform, self.output / "console.log", append=restart)
        self.boot_baseline = self.console.boots() if restart else 0
        self.console.start()
        self.log = (self.output / "app.log").open("a" if restart else "w")
        if restart:
            self.last_screen_digest = None
            self.status_mode = 0
        env = dict(os.environ, PYTHONUNBUFFERED="1")
        offset = self.mark()
        if self.skip_install:
            # An install with --logs right after the warm-up's install resets the
            # old firmware far more often than a plain install, so attach the log
            # stream and restart the already installed app instead.
            self.process = subprocess.Popen(self.args("logs"), stdout=self.log,
                                            stderr=subprocess.STDOUT, env=env,
                                            start_new_session=True)
            time.sleep(2)
            if self.process.poll() is not None:
                raise RuntimeError(f"Install/log process exited; see {self.output / 'app.log'}")
            self.set_app_running(False)
            offset = self.mark()
            self.set_app_running(True)
        else:
            self.process = subprocess.Popen(self.args("install", self.pbw, "--logs"),
                                            stdout=self.log, stderr=subprocess.STDOUT,
                                            env=env, start_new_session=True)
            self.wait(r"App install succeeded", offset, timeout=120)
        if self.platform == "aplite":
            self.screenshot(self.output / "initial.png")
        else:
            self.wait(r"STORE_SCREEN ", offset, timeout=60)

    def set_app_running(self, running):
        action = "Start" if running else "Stop"
        marker = "STORE_APP_START_SENT" if running else "STORE_APP_STOPPED"
        script = f"""def control():
    import time
    from uuid import UUID
    from libpebble2.exceptions import TimeoutError as ProtocolTimeout
    target = UUID({self.uuid!r})
    pebble.send_packet(protocol.AppRunState(data=protocol.AppRunState{action}(uuid=target)))
    if {running!r}:
        print({marker!r})
        return
    deadline = time.monotonic() + 20
    while time.monotonic() < deadline:
        try:
            state = pebble.send_and_read(protocol.AppRunState(data=protocol.AppRunStateRequest()), protocol.AppRunState, timeout=5)
        except ProtocolTimeout:
            print("Waiting for app run-state acknowledgement", flush=True)
            continue
        active = isinstance(state.data, protocol.AppRunStateStart) and state.data.uuid == target
        if active == {running!r}:
            print({marker!r})
            return
        time.sleep(0.1)
    raise RuntimeError("App did not reach the requested run state")

control()
"""
        args = self.args("repl")
        self.command_log.write(" ".join(args) + f" # app {action.lower()}\n")
        self.command_log.flush()
        result = subprocess.run(args, input=script, text=True, capture_output=True,
                                timeout=60)
        self.command_log.write(result.stdout + result.stderr)
        self.command_log.flush()
        # The SDK REPL exits zero even when an executed statement raises.
        if result.returncode or marker not in result.stdout:
            raise RuntimeError(f"App {action.lower()} failed; see {self.output / 'commands.log'}")

    def message(self, integers=None, binary=None, strings=None):
        args = ["--app-uuid", self.uuid]
        for option, values in (("--int", integers), ("--bytes", binary), ("--string", strings)):
            if values:
                args.append(option)
                args.extend(f"{self.keys[key]}={value}" for key, value in values.items())
        self.run("send-app-message", *args)

    def set_scene(self, scene, number):
        flags = scene["flags"]
        board = board_bytes(scene["fen"])
        board_hash = 0
        for value in board:
            board_hash = (board_hash * 31 + value) & 0xffffffff
        suffix = f"{flags} 0 0 {board_hash} {square(scene['last'][0])} {square(scene['last'][1])}"
        self.message(integers={"MSG": 2, "THEME": scene["theme"],
                               "STATUS_MODES": 15, "ANIMATIONS": 1})
        self.message(
            integers={"MSG": 3, "GAME_ID": number, "FLAGS": flags,
                      "DEADLINE": int(time.time()) + 2 * 86400,
                      "PERIOD": 3 * 86400, "END_TIME": 0},
            binary={"BOARD": board.hex(),
                    "LAST_SQ": bytes(map(square, scene["last"])).hex(),
                    "CLOCKS": struct.pack("<ii", 2 * 86400, 3 * 86400).hex(),
                    "RATINGS": struct.pack("<hh", 1850, 1900).hex()},
            strings={"OPPONENT": scene["opponent"], "MOVES": scene["moves"],
                     "RESULT": scene.get("result", ""), "TC_LABEL": "Chess.com Daily 3d"})
        offset = self.mark()
        self.message(integers={"MSG": 5, "TOTAL": 1},
                     binary={"ORDER": struct.pack("<I", number).hex()})
        match = self.wait_for_screen(
            rf"STORE_SCREEN {number} {scene['theme']} (\d+) {suffix}\b", offset)
        mode = self.status_mode if match is None else int(match.group(1))
        target = 0 if self.platform == "chalk" else scene["mode"]
        for _ in range((target - mode) % 5):
            offset = self.mark()
            self.run("emu-button", "click", "select")
            mode = (mode + 1) % 5
            self.wait_for_screen(
                rf"STORE_SCREEN {number} {scene['theme']} {mode} {suffix}\b", offset)
        self.status_mode = mode

    def screenshot(self, path):
        self.run("screenshot", "--no-open", path)
        image = path.read_bytes()
        header = image[:24]
        if header[:8] != b"\x89PNG\r\n\x1a\n" or struct.unpack(">II", header[16:24]) != SIZES[self.platform]:
            raise ValueError(f"Invalid screenshot dimensions: {path}")
        if self.platform == "aplite":
            digest = hashlib.sha256(image).digest()
            if digest == self.last_screen_digest:
                raise RuntimeError(f"Aplite display did not update; see {path}")
            self.last_screen_digest = digest

    def firmware_resets(self):
        """Firmware resets seen on the console, or None when it was not captured."""
        if self.console is None or not self.console.connected:
            return None
        boots = self.console.boots() - self.boot_baseline
        # Without a running QEMU the install itself boots the watch: not a reset.
        return max(0, boots - (0 if self.qemu_was_running else 1))

    def diagnostics(self, stage):
        alive = emulator_state.qemu_alive(self.platform)
        resets = self.firmware_resets()
        captured = resets is not None
        if resets:
            verdict = "emulator reset"
        elif alive is False:
            verdict = "emulator process exited"
        elif captured:
            verdict = "no emulator reset: log connection dropped or app error"
        else:
            verdict = "unknown: console not captured"
        return {"stage": stage, "qemu_alive": alive, "firmware_resets": resets,
                "reset_reasons": self.console.reset_reasons() if captured else [],
                "console_captured": captured, "verdict": verdict}

    def stop_logs(self):
        if self.console is not None:
            self.console.stop()
        if self.process is not None and self.process.poll() is None:
            os.killpg(self.process.pid, signal.SIGINT)
            try:
                self.process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                os.killpg(self.process.pid, signal.SIGTERM)
                self.process.wait(timeout=10)
        if self.log:
            self.log.close()

    def close(self):
        self.stop_logs()
        if self.command_log:
            self.command_log.close()


def start_with_retry(capture, label):
    """Start, retrying once only when the firmware reset during startup.

    App errors and crashes do not reboot the firmware, so they still fail.
    Returns a record of the retry, or None.
    """
    try:
        capture.start()
        return None
    except (RuntimeError, TimeoutError) as error:
        resets = capture.firmware_resets()
        if not resets:
            raise
        retry = {"error": str(error), "firmware_resets": resets,
                 "reset_reasons": capture.console.reset_reasons()}
    print(f"{label}: firmware reset during startup ({retry['error']}); "
          f"retrying startup once", flush=True)
    for reason in retry["reset_reasons"]:
        print(f"  reset reason: {reason}", flush=True)
    capture.stop_logs()
    warmup.wait_until_ready(capture.platform, label)
    time.sleep(warmup.MIN_UPTIME)
    capture.start(restart=True)
    return retry


def collect_diagnostics(capture, stage):
    # Collect before any screenshot: pebble commands can relaunch a dead QEMU.
    try:
        return capture.diagnostics(stage)
    except Exception as error:  # Diagnostics must never hide the real failure.
        return {"stage": stage, "qemu_alive": None, "firmware_resets": None,
                "reset_reasons": [], "console_captured": False,
                "verdict": f"unknown: diagnostics failed ({error})"}


def print_diagnostics(diagnostics, capture, platform):
    print(f"{platform}: diagnostics: {diagnostics['verdict']} "
          f"(stage {diagnostics['stage']}, qemu alive {diagnostics['qemu_alive']}, "
          f"firmware resets {diagnostics['firmware_resets']})", flush=True)
    for reason in diagnostics["reset_reasons"]:
        print(f"  reset reason: {reason}", flush=True)
    try:
        capture.command_log.flush()
    except (AttributeError, ValueError, OSError):
        pass
    for name in ("app.log", "commands.log"):
        print(f"--- {name} (last 30 lines) ---", flush=True)
        print(emulator_state.printable_tail(capture.output / name, 30), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--platform", required=True, choices=sorted(SIZES))
    parser.add_argument("--pbw", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--skip-install", action="store_true",
                        help="The --pbw was just installed by warmup.py: attach logs and "
                             "restart the app instead of reinstalling it")
    args = parser.parse_args()
    root = args.output.resolve()
    capture = Capture(args.platform, args.pbw.resolve(strict=True),
                      root / "logs" / args.platform, args.skip_install)
    logs = capture.output
    images = root / args.platform
    images.mkdir(parents=True, exist_ok=True)
    scenes = (SCENES[0], SCENES[1], SCENES[4]) if args.platform in MONO else SCENES
    report = {"platform": args.platform, "success": False}
    stage = "startup"
    try:
        report["startup_retry"] = start_with_retry(capture, args.platform)
        for index, scene in enumerate(scenes, 1):
            stage = f"scene {scene['name']}"
            capture.set_scene(scene, index)
            path = images / f"{args.platform}-{scene['name']}.png"
            capture.screenshot(path)
            print(f"{args.platform}: {path}", flush=True)
        report["success"] = True
    except Exception as error:
        report["error"] = str(error)
        report["diagnostics"] = collect_diagnostics(capture, stage)
        report["evidence"] = ["app.log", "commands.log", "console.log", "failure.png"]
        # Best-effort screen capture; it must not hide the real failure.
        try:
            subprocess.run(capture.args("screenshot", "--no-open", logs / "failure.png"),
                           capture_output=True, timeout=60)
        except (OSError, subprocess.SubprocessError):
            pass
        print(f"{args.platform}: FAILED: {error}", flush=True)
        print_diagnostics(report["diagnostics"], capture, args.platform)
        raise
    finally:
        try:
            capture.close()
        finally:
            logs.mkdir(parents=True, exist_ok=True)
            (logs / "report.json").write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
