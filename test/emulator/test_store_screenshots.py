import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import MagicMock, patch

import store_screenshots as store


def make_pbw(directory):
    path = Path(directory) / "capture.pbw"
    info = {"displayName": "Chess Viewer Store Capture", "uuid": "1234-uuid", "appKeys": {"MSG": 1}}
    with zipfile.ZipFile(path, "w") as package:
        package.writestr("appinfo.json", json.dumps(info))
    return path


class FakeConsole:
    def __init__(self, boots=0, connected=True, reasons=()):
        self.boot_count, self.connected, self.reasons = boots, connected, list(reasons)

    def boots(self):
        return self.boot_count

    def reset_reasons(self):
        return self.reasons


class StoreScreenshotTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.capture = store.Capture("diorite", make_pbw(self.directory.name),
                                     Path(self.directory.name) / "logs")

    def test_start_with_retry_returns_none_on_success(self):
        self.capture.start = MagicMock()
        self.assertIsNone(store.start_with_retry(self.capture, "x"))
        self.capture.start.assert_called_once_with()

    def test_start_with_retry_retries_once_after_a_proven_reset(self):
        calls = []
        self.capture.start = MagicMock(side_effect=[RuntimeError("boom"), None])
        self.capture.firmware_resets = MagicMock(return_value=1)
        self.capture.console = FakeConsole(2, reasons=["Safely rebooted due to Event Queue Full"])
        self.capture.stop_logs = MagicMock(side_effect=lambda: calls.append("stop"))
        with patch.object(store.warmup, "wait_until_ready",
                          side_effect=lambda *a: calls.append("ready")), \
             patch.object(store.time, "sleep", side_effect=lambda s: calls.append(("sleep", s))):
            retry = store.start_with_retry(self.capture, "x")
        self.assertEqual(calls, ["stop", "ready", ("sleep", store.warmup.MIN_UPTIME)])
        self.assertEqual(self.capture.start.call_args_list[1].kwargs, {"restart": True})
        self.assertEqual(retry, {"error": "boom", "firmware_resets": 1,
                                 "reset_reasons": ["Safely rebooted due to Event Queue Full"]})

    def test_start_with_retry_reraises_without_a_reset(self):
        for resets in (0, None):
            with self.subTest(resets=resets):
                self.capture.start = MagicMock(side_effect=TimeoutError("slow"))
                self.capture.firmware_resets = MagicMock(return_value=resets)
                with patch.object(store.warmup, "wait_until_ready") as ready:
                    with self.assertRaises(TimeoutError):
                        store.start_with_retry(self.capture, "x")
                ready.assert_not_called()
                self.capture.start.assert_called_once_with()

    def test_start_with_retry_does_not_retry_twice(self):
        self.capture.start = MagicMock(side_effect=[RuntimeError("one"), RuntimeError("two")])
        self.capture.firmware_resets = MagicMock(return_value=1)
        self.capture.console = FakeConsole(2)
        self.capture.stop_logs = MagicMock()
        with patch.object(store.warmup, "wait_until_ready"), patch.object(store.time, "sleep"):
            with self.assertRaisesRegex(RuntimeError, "two"):
                store.start_with_retry(self.capture, "x")
        self.assertEqual(self.capture.start.call_count, 2)

    def test_firmware_resets_subtracts_the_initial_boot_only_when_qemu_was_not_running(self):
        self.assertIsNone(self.capture.firmware_resets())
        self.capture.console = FakeConsole(1, connected=False)
        self.assertIsNone(self.capture.firmware_resets())
        self.capture.console = FakeConsole(1)
        self.capture.qemu_was_running = False
        self.assertEqual(self.capture.firmware_resets(), 0)
        self.capture.console = FakeConsole(2)
        self.assertEqual(self.capture.firmware_resets(), 1)
        self.capture.qemu_was_running = True
        self.assertEqual(self.capture.firmware_resets(), 2)
        self.capture.boot_baseline = 2
        self.assertEqual(self.capture.firmware_resets(), 0)

    def verdict(self, alive, console, was_running=True):
        self.capture.console, self.capture.qemu_was_running = console, was_running
        with patch.object(store.emulator_state, "qemu_alive", return_value=alive):
            return self.capture.diagnostics("startup")

    def test_diagnostic_verdicts(self):
        result = self.verdict(True, FakeConsole(1, reasons=["reset"]))
        self.assertEqual(result["verdict"], "emulator reset")
        self.assertEqual(result["reset_reasons"], ["reset"])
        self.assertEqual(self.verdict(False, FakeConsole(0))["verdict"], "emulator process exited")
        self.assertEqual(self.verdict(True, FakeConsole(0))["verdict"],
                         "no emulator reset: log connection dropped or app error")
        self.assertEqual(self.verdict(True, None)["verdict"],
                         "unknown: console not captured")
        self.assertEqual(self.verdict(True, FakeConsole(0, connected=False))["verdict"],
                         "unknown: console not captured")

    def test_skip_install_attaches_logs_and_restarts_the_app(self):
        self.capture.skip_install = True
        commands = []

        def fake_popen(args, **kwargs):
            commands.append(args)
            process = MagicMock()
            process.poll.return_value = None
            return process

        def fake_run(args, **kwargs):
            commands.append(args)
            return MagicMock(returncode=0, stdout="STORE_WATCH_READY\n", stderr="")

        console = MagicMock()
        console.boots.return_value = 0
        with patch.object(store.subprocess, "Popen", side_effect=fake_popen), \
             patch.object(store.subprocess, "run", side_effect=fake_run), \
             patch.object(store.emulator_state, "ConsoleCapture", return_value=console), \
             patch.object(store.emulator_state, "qemu_alive", return_value=True), \
             patch.object(store.Capture, "set_app_running") as running, \
             patch.object(store.Capture, "wait") as wait, \
             patch.object(store.time, "sleep"):
            self.capture.start()
        self.assertEqual([c[1] for c in commands], ["repl", "logs"])
        self.assertFalse(any("install" in c for c in commands))
        self.assertEqual([c.args for c in running.call_args_list], [(False,), (True,)])
        console.start.assert_called_once()
        self.assertEqual(wait.call_args.args[0], r"STORE_SCREEN ")
        self.capture.log.close()
        self.capture.command_log.close()

    def test_skip_install_fails_when_the_log_process_exits(self):
        self.capture.skip_install = True
        process = MagicMock()
        process.poll.return_value = 1
        console = MagicMock()
        console.boots.return_value = 0
        with patch.object(store.subprocess, "Popen", return_value=process), \
             patch.object(store.subprocess, "run", return_value=MagicMock(
                 returncode=0, stdout="STORE_WATCH_READY\n", stderr="")), \
             patch.object(store.emulator_state, "ConsoleCapture", return_value=console), \
             patch.object(store.emulator_state, "qemu_alive", return_value=True), \
             patch.object(store.Capture, "set_app_running") as running, \
             patch.object(store.time, "sleep"):
            with self.assertRaisesRegex(RuntimeError, "Install/log process exited"):
                self.capture.start()
        running.assert_not_called()
        self.capture.log.close()
        self.capture.command_log.close()


if __name__ == "__main__":
    unittest.main()
