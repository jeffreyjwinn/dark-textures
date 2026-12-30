"""Drives a real Betterbird or Thunderbird, headless, with a throwaway profile.

Shared by the tests of the add-ons. Set BETTERBIRD to the program if it is not in
a usual place. The profile has made-up accounts that never connect; your own
profile is not used. A test's parts do not depend on each other and run at the
same time, each in its own Betterbird. Give a folder to get screenshots.
"""
import base64
import json
import os
import pathlib
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
ROOT = pathlib.Path(__file__).resolve().parent.parent
PORT = int(os.environ.get("TEST_PORT", 28291))  # and the ones after it, one per part
PREFS = {
    "app.update.enabled": False,
    "app.donation.eoy.version.viewed": 999,
    "browser.shell.checkDefaultClient": False,
    "mail.shell.checkDefaultClient": False,
    "mail.provider.suppress_dialog_on_startup": True,
    "mail.spotlight.firstRunDone": True,
    "mail.winsearch.firstRunDone": True,
    "mailnews.start_page.enabled": False,
    "mailnews.start_page_override.mstone": "ignore",
    "datareporting.policy.dataSubmissionEnabled": False,
    "network.proxy.type": 1,
    "network.proxy.socks": "127.0.0.1",
    "network.proxy.socks_port": 9,
    "mail.server.default.login_at_startup": False,
    "mail.server.default.check_new_mail": False,
}


def program():
    options = [os.environ.get("BETTERBIRD"), r"C:\Program Files\Betterbird\betterbird.exe",
               shutil.which("betterbird"), "/usr/lib/betterbird/betterbird", "/opt/betterbird/betterbird"]
    for option in options:
        if option and pathlib.Path(option).exists():
            return option
    sys.exit("Betterbird not found; set BETTERBIRD")


class Marionette:
    def __init__(self, port):
        self.log = []
        for _ in range(120):
            try:
                self.socket = socket.create_connection(("127.0.0.1", port), timeout=20)
                break
            except OSError:
                time.sleep(0.5)
        else:
            raise RuntimeError("Betterbird did not start")
        self.file = self.socket.makefile("rb")
        self.id = 0
        self.receive()
        self.send("WebDriver:NewSession", {"strictFileInteractability": False})
        self.send("Marionette:SetContext", {"value": "chrome"})
        self.send("WebDriver:SetTimeouts", {"script": 30000})

    def receive(self):
        size = b""
        while (c := self.file.read(1)) != b":":
            if not c:
                raise RuntimeError("Betterbird closed the connection")
            size += c
        return json.loads(self.file.read(int(size)))

    def send(self, command, params=None):
        self.id += 1
        data = json.dumps([0, self.id, command, params or {}])
        self.socket.sendall(f"{len(data.encode())}:{data}".encode())
        _, _, error, result = self.receive()
        if error:
            raise RuntimeError(f"{error['error']}: {error['message']}\n{error['stacktrace'][:800]}")
        return result

    def run(self, body, *args):
        """Run the body of an async function in the main window."""
        script = """
          const [args, done] = [arguments[0], arguments[1]];
          const { MailServices } = ChromeUtils.importESModule("resource:///modules/MailServices.sys.mjs");
          const { MailUtils } = ChromeUtils.importESModule("resource:///modules/MailUtils.sys.mjs");
          const win = Services.wm.getMostRecentWindow("mail:3pane");
          const sleep = ms => new Promise(r => win.setTimeout(r, ms));
          const until = async (f, what) => {
            for (let i = 0; i < 100; i++) { const v = await f(); if (v) return v; await sleep(100); }
            throw new Error("Timed out: " + (what ?? f));
          };
          const pane = () => win.gTabmail.tabInfo[0].chromeBrowser.contentWindow;
          const host = s => s.hostname ?? s.hostName;  // older versions: hostName
          const server = n => MailServices.accounts.accounts
            .find(a => host(a.incomingServer) == n + ".invalid").incomingServer;
          const css = (w, sel, prop) => w.getComputedStyle(w.document.querySelector(sel))[prop];
          (async () => {""" + body + """})().then(v => done({ value: v ?? null }),
            e => done({ error: `${e}\\n${e.stack}` }));"""
        result = self.send("WebDriver:ExecuteAsyncScript",
                           {"script": script, "args": [args], "sandbox": "system", "newSandbox": True})["value"]
        if "error" in result:
            raise RuntimeError(result["error"])
        return result["value"]

    def check(self, what, ok, detail=""):
        self.log.append((ok, what, detail))

    def wait_for(self, body, wanted, *args):
        """Repeat until the result is as wanted; gives the last result."""
        for _ in range(50):
            result = self.run(body, *args)
            if wanted(result):
                break
            time.sleep(0.1)
        return result

    def shot(self, name, handle=None):
        """Screenshot of the main window, or of the window with this address."""
        if not SHOTS:
            return
        original = self.send("WebDriver:GetWindowHandle")["value"]
        for window in self.send("WebDriver:GetWindowHandles") if handle else []:
            self.send("WebDriver:SwitchToWindow", {"handle": window})
            if handle in self.send("WebDriver:GetCurrentURL")["value"]:
                break
        image = self.send("WebDriver:TakeScreenshot", {"full": False})["value"]
        (SHOTS / f"{name}.png").write_bytes(base64.b64decode(image))
        self.send("WebDriver:SwitchToWindow", {"handle": original})

SETUP = """
  for (const [i, name] of ["work", "home", "club"].entries()) {
    const s = MailServices.accounts.createIncomingServer("me", name + ".invalid", "pop3");
    s.prettyName = `me@${name}.invalid`;
    const identity = MailServices.accounts.createIdentity();
    identity.email = `me@${name}.invalid`; identity.fullName = "Me";
    const smtp = MailServices.outgoingServer.createServer("smtp");
    smtp.QueryInterface(Ci.nsISmtpServer).hostname = name + ".invalid";
    identity.smtpServerKey = smtp.key;
    const account = MailServices.accounts.createAccount();
    account.incomingServer = s; account.addIdentity(identity);
    if (!s.rootFolder.containsChildNamed("Inbox")) s.rootFolder.createSubfolder("Inbox", null);
    const inbox = await until(() => s.rootFolder.getFolderWithFlags(Ci.nsMsgFolderFlags.Inbox)
      ?? s.rootFolder.getChildNamed("Inbox"));
    inbox.setFlag(Ci.nsMsgFolderFlags.Inbox);
    inbox.QueryInterface(Ci.nsIMsgLocalMailFolder);
    for (let n = 1; n < 6; n++) {
      inbox.addMessage(`From - \\nMessage-ID: <${n}@${name}.invalid>\\nDate: ${n + i * 5} Dec 2026 10:00:00 +0000\\n` +
        `From: Sender ${n} <s${n}@example.invalid>\\nTo: me@${name}.invalid\\nSubject: ${name} message ${n}\\n\\nHello ${n}\\n`);
    }
  }
"""

def open_folder(m, name):
    m.run("""pane().displayFolder(server(args[0]).rootFolder.getChildNamed("Inbox").URI);
             await until(() => pane().gFolder && host(pane().gFolder.server) == args[0] + ".invalid" && pane().gDBView?.rowCount == 5);
             await sleep(100);""", name)

def install(m, name):
    """Install the newest build of an add-on."""
    xpi = max((ROOT / "dist").glob(f"{name}-*.xpi"), key=lambda p: p.stat().st_mtime)
    m.send("Addon:Install", {"path": str(xpi), "temporary": False})


def wait_for_folders(m):
    m.run("""await until(() => pane()?.document.readyState == "complete"); win.resizeTo(1300, 850);
             await until(() => pane().document.querySelectorAll("#folderTree li[data-server-type]").length >= 3);""")

def no_errors(m, *names):
    # "Closed conduit" comes from the program itself, when an add-on with a storage listener is removed.
    errors = m.run("""return Services.console.getMessageArray().map(String)
        .filter(t => new RegExp(args[0], "i").test(t) && /error/i.test(t) && !/on closed conduit/.test(t))
        .map(t => t.slice(0, 400)).slice(0, 5)""", "|".join(names))
    m.check("no errors were logged", not errors, errors)


def page(m, body):
    """Run the body of a function in the settings page, which must be open in the second tab."""
    script = """
      const document = content.document;
      const $ = s => document.querySelector(s);
      const set = (e, v) => { if (e.type == "checkbox") e.checked = v; else e.value = v;
        for (const type of ["input", "change"]) e.dispatchEvent(new content.Event(type, { bubbles: true })); };
      let result;
      try { result = { value: (() => {""" + body + """})() ?? null }; } catch (e) { result = { error: String(e) }; }
      sendAsyncMessage("test:result", result);"""
    result = m.run("""
      const { messageManager } = win.gTabmail.tabInfo[1].browser;
      const answer = new Promise(resolve => messageManager.addMessageListener("test:result", function got(message) {
        messageManager.removeMessageListener("test:result", got); resolve(message.data); }));
      messageManager.loadFrameScript("data:,(function(){" + encodeURIComponent(args[0]) + "})()", false);
      return await answer;""", script)
    if "error" in result:
        raise RuntimeError(result["error"])
    return result["value"]

def run_part(number, part, prepare, names):
    port = PORT + number
    processes = []

    def launch(log):
        processes.append(subprocess.Popen(
            [program(), "--headless", "--marionette", "--remote-allow-system-access", "--no-remote", "--profile", profile],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            env={**os.environ, "MOZ_HEADLESS_WIDTH": "1400", "MOZ_HEADLESS_HEIGHT": "900",
                 "MOZ_REMOTE_ALLOW_SYSTEM_ACCESS": "1"}))  # newer versions want this instead of the option
        client = Marionette(port)
        client.log = log
        client.restart = restart
        client.quit = lambda: client.send("Marionette:Quit", {"flags": ["eForceQuit"]})
        clients.append(client)
        return client

    def restart():
        """Quit properly, so that everything is saved, and start again."""
        try:
            clients[-1].quit()
        except (RuntimeError, OSError):
            pass
        processes[-1].wait(20)
        return launch(clients[-1].log)

    clients = []
    log = []
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
        lines = [f"user_pref({json.dumps(k)}, {json.dumps(v)});" for k, v in {**PREFS, "marionette.port": port}.items()]
        pathlib.Path(profile, "user.js").write_text("\n".join(lines), "utf-8")
        try:
            m = launch(log)
            part(m, prepare(m))
            no_errors(clients[-1], *names)
        except Exception as error:
            log.append((False, "the part ran to its end", str(error)))
        finally:
            # The profile is thrown away, so there is nothing to shut down neatly.
            for process in processes:
                if process.poll() is None:
                    process.kill()
                    process.wait()
    return log

SHOTS = pathlib.Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else None


def run_parts(parts, prepare, *names):
    """Run the parts, print the results and exit. `names` are looked for in logged errors."""
    if SHOTS:
        SHOTS.mkdir(parents=True, exist_ok=True)
    start = time.time()
    failures = 0
    with ThreadPoolExecutor(len(parts)) as pool:
        jobs = [pool.submit(run_part, i, part, prepare, names) for i, part in enumerate(parts)]
        for part, job in zip(parts, jobs):
            print(part.__name__.removeprefix("part_").replace("_", " "))
            for ok, what, detail in job.result():
                failures += not ok
                print(("  ok    " if ok else "  FAIL  ") + what + ("" if ok else f"  {detail!r}"))
    print(f"{time.time() - start:.0f} s")
    sys.exit(f"{failures} failed" if failures else 0)
