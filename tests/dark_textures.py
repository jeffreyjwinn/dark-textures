"""Try the built Dark Textures in a real Betterbird, headless.

    python tools/build.py dark-textures && python tests/dark_textures.py [screenshot folder]

See harness.py for how it runs. If there is a build of the Account Styles add-on in
dist/ too, the two are also tried together.
"""
from harness import ROOT, SETUP, install, open_folder, page, run_parts, wait_for_folders

ADDON = """const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
           const addon = await AddonManager.getAddonByID("dark-textures@jeffreyjwinn.github.io");"""
# Default colors: graphite.
BASE = "rgb(27, 29, 33)"
FOLDERS = "return [css(pane(), '#folderPane', 'backgroundColor'), css(pane(), '#folderPane', 'backgroundImage').slice(0, 27)]"
LIST = "return css(pane(), '#threadPane', 'backgroundColor')"
SVG = 'url("chrome://dark-textures'
# The number of different colors in a small piece of a window: 1 if no texture is drawn.
DRAWN = """const drawn = async (w, x, y) => {
    let n = 0;
    for (let i = 0; i < 20 && n < 3; i++) {
      await sleep(100);
      const c = w.document.createElementNS("http://www.w3.org/1999/xhtml", "canvas"); c.width = 60; c.height = 12;
      const g = c.getContext("2d"); g.drawWindow(w, x, y, 60, 12, "red");
      n = new Set(new Uint32Array(g.getImageData(0, 0, 60, 12).data.buffer)).size;
    }
    return n; };"""


def check_drawn(m, what, window, x, y):
    """`window` is a JS expression; negative places count from the far side."""
    n = m.run(DRAWN + f"""const w = {window};
        return await drawn(w, {x} < 0 ? w.innerWidth + {x} : {x}, {y} < 0 ? w.innerHeight + {y} : {y});""")
    m.check(f"a texture is drawn: {what}", n >= 3, n)


def system_dark(m, dark):
    """Make the program believe the operating system is set to dark, or light."""
    m.run('Services.prefs.setIntPref("ui.systemUsesDarkTheme", args[0]); await sleep(200);', int(dark))


def prepare(m):
    system_dark(m, False)
    m.run(SETUP)
    wait_for_folders(m)
    open_folder(m, "work")
    before = m.run(LIST)
    install(m, "dark-textures")
    m.wait_for(LIST, lambda c: c == BASE)
    return before


def open_message(m):
    m.run("""pane().threadTree.selectedIndex = 1;
             await until(() => pane().messagePane.messageBrowser?.contentWindow?.gMessage);
             await until(() => pane().messagePane.messageBrowser.contentWindow.getMessagePaneBrowser()
               .contentDocument?.body?.textContent.includes("Hello"), "message text");""")


def open_settings(m):
    """Through the Tools menu, as a user would."""
    m.run("""const popup = win.document.getElementById("taskPopup");
             popup.openPopup(win.document.getElementById("tabmail"), "after_start");
             await until(() => popup.state == "open", "menu open");
             const item = await until(() => [...popup.children].find(i => i.label?.startsWith("Dark Textures")), "menu item");
             popup.activateItem(item);
             await until(() => win.gTabmail.tabInfo.length == 2, "settings tab");
             win.gTabmail.switchToTab(0);""")
    m.wait_for("return win.gTabmail.tabInfo[1].browser?.currentURI.spec", lambda u: u and "options.html" in u)
    for _ in range(50):
        if page(m, "return document.querySelectorAll('#textures button').length"):
            break
        m.run("await sleep(100)")


def set_config(m, js):
    """Import a settings file: the current settings changed by `js`, which edits `c`."""
    page(m, """const c = { colors: {}, texture: {} };""" + js + """
               const files = new content.DataTransfer();
               files.items.add(new content.File([JSON.stringify(c)], "x.json"));
               $("#importFile").files = files.files;
               $("#importFile").dispatchEvent(new content.Event("change"));""")


def part_mail_window(m, before):
    m.check("the message list has the chosen color", m.run(LIST) == BASE != before, [m.run(LIST), before])
    got = m.run(FOLDERS)
    m.check("the folder pane has a color and a texture", got[1] == SVG, got)
    scheme = m.wait_for("return [win, pane()].map(w => w.matchMedia('(prefers-color-scheme: dark)').matches)", all)
    m.check("the windows are in dark mode", all(scheme), scheme)
    open_message(m)
    got = m.run("""const w = pane().messagePane.messageBrowser.contentWindow;
        const body = w.getMessagePaneBrowser().contentWindow;
        return { box: css(w, "#messagepanebox", "backgroundImage").slice(0, 27),
                 header: css(w, "#messageHeader", "backgroundColor"),
                 text: css(w, ".headerValue, #expandedsubjectBox", "color"),
                 body: css(body, "body", "backgroundImage"), root: css(body, ":root", "backgroundImage") }""")
    m.check("the message header is textured", got["box"] == SVG, got)
    m.check("the message itself is left alone", got["body"] == "none" and got["root"] == "none", got)
    check_drawn(m, "toolbars", "win", 100, 12)
    check_drawn(m, "folder pane", "pane()", 60, -60)
    check_drawn(m, "message list", "pane()", 500, 220)
    check_drawn(m, "message header", "pane().messagePane.messageBrowser.contentWindow", 300, 12)
    m.shot("mail-table")
    m.run("""Services.prefs.setIntPref("mail.threadpane.listview", 0); await sleep(600);""")
    m.shot("mail-cards")

    m.run(ADDON + "await addon.disable();")
    got = m.wait_for(LIST, lambda c: c == before)
    m.check("disabling the add-on restores the old look", got == before, [got, before])
    m.check("and leaves no texture", m.run(FOLDERS)[1] == "none")
    left = m.wait_for("return win.document.documentElement.hasAttribute('lwtheme')", lambda x: not x)
    m.check("and no theme", not left)


def part_settings(m, before):
    open_settings(m)
    m.run("win.gTabmail.switchToTab(1); await sleep(500);")
    m.shot("settings")
    m.run("win.gTabmail.switchToTab(0);")
    m.check("the settings page shows the credits",
            "Developed by Jeffrey Winn" in page(m, "return $('#credits').textContent"))
    count = page(m, "return document.querySelectorAll('#textures button').length")
    m.check("all textures are offered", count == 14, count)

    page(m, "$('#presets [data-value=midnight]').click()")
    got = m.wait_for(LIST, lambda c: c == "rgb(18, 26, 43)")
    m.check("choosing colors applies them", got == "rgb(18, 26, 43)", got)
    page(m, "$('#textures [data-value=none]').click()")
    got = m.wait_for(FOLDERS, lambda r: r[1] == "none")
    m.check("no texture means none", got[1] == "none", got)

    # A picture of one's own, as if picked in the file dialog.
    page(m, """const canvas = document.createElement("canvas"); canvas.width = 3000; canvas.height = 1500;
               const g = canvas.getContext("2d");
               const fill = g.createLinearGradient(0, 0, 3000, 1500);
               fill.addColorStop(0, "#ff8800"); fill.addColorStop(1, "#0044ff"); g.fillStyle = fill; g.fillRect(0, 0, 3000, 1500);
               canvas.toBlob(blob => {
                 const files = new content.DataTransfer();
                 files.items.add(new content.File([blob], "picture.png", { type: "image/png" }));
                 $("#imageFile").files = files.files;
                 $("#imageFile").dispatchEvent(new content.Event("change"));
               });""")
    got = m.wait_for("return [css(pane(), '#folderPane', 'backgroundImage').slice(0, 27), css(pane(), '#folderPane', 'backgroundSize')]",
                     lambda r: r[0] == SVG)
    m.check("a picture can be used", got == [SVG, "cover"], got)
    check_drawn(m, "picture in the message list", "pane()", 600, 220)
    width = page(m, "return Number(getComputedStyle($('#textures [data-value=image] .sample')).backgroundImage.match(/width%3D%22(\\d+)/)?.[1] ?? 0)"
                 .replace("getComputedStyle", "content.getComputedStyle"))
    m.check("a large picture is made smaller", width == 2000, width)
    page(m, "set($('#settings input[data-key=strength]'), 40)")
    m.run("win.gTabmail.switchToTab(1);")
    page(m, "$('#textures').scrollIntoView()")
    m.run("await sleep(500)")
    m.shot("settings-textures")
    m.run("win.gTabmail.switchToTab(0);")
    m.run("await sleep(500)")
    m.shot("picture")

    # Bad values in a file must not reach the style sheet.
    set_config(m, """c.colors = { background: "red; } * { display: none", text: "#777777", accent: "#ffee00" };
                     c.parts = { list: "#ffffff" }; c.texture = { kind: "constructor", strength: 9999 };""")
    got = m.wait_for("return css(pane(), '#threadPane', 'backgroundColor')", lambda c: c != "rgb(18, 26, 43)")
    parts = [int(x) for x in got[4:-1].split(",")]
    m.check("a white background is made dark", max(parts) < 110, got)

    page(m, "set($('#settings select'), 'off')")
    got = m.wait_for(LIST, lambda c: c == before)
    m.check("off means off", got == before, [got, before])
    page(m, "set($('#settings select'), 'system')")
    m.run("await sleep(600)")
    state = "return [css(pane(), '#threadPane', 'backgroundColor'), win.document.documentElement.hasAttribute('lwtheme')]"
    got = m.run(state)
    m.check("following the system: nothing changes while that is light", got == [before, False], got)
    system_dark(m, True)
    got = m.wait_for(state, lambda r: r[0] != before and r[1])
    m.check("following the system: dark when that turns dark", got[0] != before and got[1], got)
    system_dark(m, False)
    got = m.wait_for(state, lambda r: r == [before, False])
    m.check("following the system: and back", got == [before, False], got)


TEXTURES = ["paper", "leather", "brushed", "linen", "carbon", "dots", "grid", "stripes", "hexagons", "waves", "triangles"]


def part_every_texture(m, before):
    open_settings(m)
    open_message(m)
    for name in TEXTURES:
        page(m, f"$('#textures [data-value={name}]').click()")
        want = m.wait_for("return css(pane(), '#folderPane', 'backgroundImage')", lambda i: i != before)
        m.run("await sleep(350)")
        # A tile that draws nothing would be a mistake in its SVG.
        spread = m.run("""const image = css(pane(), "#folderPane", "backgroundImage").slice(5, -2);
            const w = win; const img = w.document.createElementNS("http://www.w3.org/1999/xhtml", "img");
            img.src = image; await img.decode();
            const c = w.document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
            c.width = img.naturalWidth; c.height = img.naturalHeight;
            const g = c.getContext("2d"); g.drawImage(img, 0, 0);
            const d = g.getImageData(0, 0, c.width, c.height).data; let min = 255, max = 0;
            for (let i = 3; i < d.length; i += 4) { min = Math.min(min, d[i]); max = Math.max(max, d[i]); }
            return max - min;""")
        m.check(f"{name} draws something", spread > 10, spread)
        before = want
        if name in ("carbon", "leather", "hexagons"):
            m.shot(f"texture-{name}")


def part_compose_and_others(m, before):
    m.run("""MailServices.compose.OpenComposeWindow(null, null, null, Ci.nsIMsgCompType.New,
               Ci.nsIMsgCompFormat.HTML, MailServices.accounts.accounts
                 .find(a => a.incomingServer == server("work")).defaultIdentity, null, null);
             const w = await until(() => Services.wm.getMostRecentWindow("msgcompose"));
             await until(() => w.document.getElementById("messageEditor")?.contentDocument?.body, "editor");
             await sleep(800);""")
    got = m.run("""const w = Services.wm.getMostRecentWindow("msgcompose");
        const e = w.document.getElementById("messageEditor").contentWindow;
        return { box: css(w, "#composeContentBox", "backgroundImage").slice(0, 27),
                 editor: css(e, "body", "backgroundImage"), html: e.document.documentElement.outerHTML }""")
    m.check("the compose window is textured", got["box"] == SVG, got)
    m.check("nothing is added to the message", got["editor"] == "none" and "svg" not in got["html"], got)
    m.shot("compose", "messengercompose")
    check_drawn(m, "compose toolbar", 'Services.wm.getMostRecentWindow("msgcompose")', 600, 36)
    check_drawn(m, "compose addresses", 'Services.wm.getMostRecentWindow("msgcompose")', 5, 90)
    m.run("""Services.wm.getMostRecentWindow("msgcompose").close(); win.focus();""")
    for name, opener, address in (("addressbook", "win.toAddressBook()", "about:addressbook"),
                                  ("preferences", "win.openPreferencesTab()", "about:preferences"),
                                  ("calendar", "win.document.getElementById('calendarButton').click()", None)):
        m.run(opener + "; await sleep(1800);")
        if address:
            got = m.run("""const t = win.gTabmail.currentTabInfo.browser.contentWindow;
                return [t.location.href, css(t, ":root", "backgroundImage").slice(0, 27)]""")
            m.check(f"{address} is textured", got[0].startswith(address) and got[1] == SVG, got)
            check_drawn(m, address, "win.gTabmail.currentTabInfo.browser.contentWindow", -80, 300)
        m.shot(name)


def part_remembering(m, before):
    open_settings(m)
    page(m, "$('#presets [data-value=forest]').click()")
    forest = "rgb(20, 32, 26)"
    green = lambda c: c == forest
    m.wait_for(LIST, green)
    m.wait_for("""return (await IOUtils.readUTF8(PathUtils.join(PathUtils.profileDir, "dark-textures.json")).catch(() => ""))
                  .includes("#14201a")""", bool)
    m.run(ADDON + "await addon.uninstall();")
    m.check("removing the add-on restores the old look", m.wait_for(LIST, lambda c: c == before) == before)
    install(m, "dark-textures")
    got = m.wait_for(LIST, green)
    m.check("settings survive removing and reinstalling", green(got), got)
    m = m.restart()
    wait_for_folders(m)
    got = m.wait_for(LIST, green)
    m.check("settings survive a restart", green(got), got)


def part_with_account_styles(m, before):
    install(m, "account-styles")
    open_message(m)
    m.wait_for("return pane().document.documentElement.dataset.accountStyle ?? null", bool)
    got = m.run("""const w = pane().messagePane.messageBrowser.contentWindow;
        return { list: css(pane(), "#threadPane", "backgroundImage"), over: css(pane(), "#threadPane > tree-view", "backgroundColor"),
                 header: css(w, "#messageHeader", "backgroundImage"), box: css(w, "#messagepanebox", "backgroundImage").slice(0, 27),
                 row: css(pane(), "#folderTree li[data-server-key]:not(.selected) > .container", "backgroundImage") }""")
    m.check("Account Styles' colors stay visible with the texture",
            got["list"].startswith("linear") and got["over"] == "rgba(0, 0, 0, 0)" and got["header"].startswith("linear")
            and got["row"].startswith("linear") and got["box"] == SVG, got)
    m.shot("with-account-styles")


if __name__ == "__main__":
    parts = [part_mail_window, part_settings, part_every_texture, part_compose_and_others, part_remembering]
    if any((ROOT / "dist").glob("account-styles-*.xpi")):
        parts.append(part_with_account_styles)
    run_parts(parts, prepare, "dark-textures", "darkTextures")
