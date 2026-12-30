# Text for addons.thunderbird.net: Dark Textures

Submit it as an extension, not as a theme.

## Name

Dark Textures

## Summary

A dark mode you can adjust, with background textures such as paper, linen or carbon fiber, or your own picture, behind your folders, messages and toolbars.

## Description

Make dark mode your own. Choose the colors, then add a texture or a picture behind your folders, message list and toolbars.

Colors

- Start from Graphite, Midnight blue, Black, Forest, Coffee, Plum or Slate
- Set the background, text and accent color, how much the panels stand out, and how strong the lines are
- Give the toolbars, folder pane, message list or message header a background of its own

Textures

- Fine grain, paper, leather, brushed metal, linen, carbon fiber, dots, grid, stripes, hexagons, waves or triangles
- Or your own picture, filling the window or repeated
- Set the strength, and for the built-in textures the size and color
- Choose where it shows: toolbars, folder pane, message list, message header, compose window, or address book, calendar and settings

Use it always, or only while your system is dark. Text stays readable: colors that would make it hard to read are adjusted. Textures are never placed on the messages themselves, and nothing is added to the messages you send.

To start, choose Tools > Dark Textures…, or open the add-on's options in Add-ons and Themes. Changes show at once. You can export your settings and import them on another computer.

While it is on, Dark Textures replaces the theme you chose in Add-ons and Themes. Switch it off to get that theme back. If your system uses high contrast, your system's colors are kept.

This add-on asks for full access because the normal add-on interface can color the window frame, but cannot add textures or restyle the panes.

Privacy: the add-on makes no network connections and shares nothing. Your settings and picture are stored on your computer only. A copy stays in your profile folder after removal, so that a reinstall finds it.

## Privacy policy

Paste the full text of [PRIVACY.md](PRIVACY.md); a link is not accepted.

## License

MIT

## Screenshots

- [mail.png](mail.png): "The mail window with the carbon fiber texture"
- [settings.png](settings.png): "Choosing a texture, here a picture of your own"

## Notes to the reviewer

Colors of the window frame, tabs and menus, and the dark setting itself, use the built-in theme API (`browser.theme.update` and `reset`). The rest needs the one Experiment, `darkTextures`: the theme API cannot put an image behind the folder pane, message list, message header, compose window or address book, and does not cover all of their colors.

The Experiment (`api/implementation.js`) does only what needs it:

- apply: registers one generated style sheet with nsIStyleSheetService as a user sheet, in place of the previous one. All its rules are inside `@-moz-document` blocks listing the program's own pages (chrome: addresses and named about: pages), so it does not style message content or the editor. It also writes the settings and the sheet to `dark-textures.json`, and the current texture as an SVG file to the folder `dark-textures`, both in the profile, and removes earlier files from that folder
- That folder is registered as `chrome://dark-textures/content/` with amIAddonManagerStartup.registerChrome. The compose window's content security policy accepts images only from chrome: and moz-icon: addresses, and this leaves the policy as it is
- loadCopy: reads the settings back from `dark-textures.json`, so that they survive a reinstall. At startup the Experiment also loads the last sheet from that file, so that windows do not first appear in other colors
- isSystemDark, onSystemChanged: tell whether the system is dark, for the option to follow it. A theme in use hides this from the normal `prefers-color-scheme` query

When the add-on is disabled or removed, the style sheet and the chrome: address are unregistered, and the theme API restores the user's theme.

All other logic is in the WebExtension part. `lib/theme.js` checks every setting, including imported files, before it is used in CSS. Pictures are decoded and re-encoded on a canvas in the settings page, and only PNG, JPEG or WebP data is accepted from an imported file. There is no minified code, third-party code, remote code or network access. The code was written with the help of an AI assistant (Claude Code).

To test: install the add-on; the window turns dark with a fine grain. Choose Tools > Dark Textures… and pick other colors and textures. Open a compose window and the address book to see them there. No account or test login is needed for the settings page and toolbars; the message list needs any mail account.

Source: https://github.com/jeffreyjwinn/dark-textures

## Before each release

1. Raise `version` in `dark-textures/manifest.json`.
2. Run `npm test`, `python tools/build.py dark-textures` and `python tests/dark_textures.py` with the newest Thunderbird release and beta.
3. Upload `dist/dark-textures-<version>.xpi`.
