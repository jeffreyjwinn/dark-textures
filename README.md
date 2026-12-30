# Dark Textures

An add-on for Thunderbird and Betterbird: a dark mode you can adjust, with
textures or your own picture behind the folders, messages and toolbars.

![The mail window with the carbon fiber texture](docs/dark-textures/mail.png)

- **Dark mode:** always, only while the system is dark, or off
- **Colors:** start from Graphite, Midnight blue, Black, Forest, Coffee, Plum or
  Slate, then set the background, text and accent color, how far layers stand
  out, and how strong the lines are. The toolbars, folder pane, message list and
  message header can each have a background of their own.
- **Texture:** fine grain, paper, leather, brushed metal, linen, carbon fiber,
  dots, grid, stripes, hexagons, waves, triangles, or a picture of your own;
  with strength, size and color, and a choice of where it shows

Text is kept readable: a background that is too light is darkened, and text that
would be too dark is lightened. The messages themselves are left alone, both the
ones you read and the ones you write. If the system uses high contrast, that wins.

It works together with [Account Styles](https://github.com/jeffreyjwinn/account-styles), whose account colors stay visible.

## Install

1. Download the `.xpi` file from the [latest release](https://github.com/jeffreyjwinn/dark-textures/releases/latest),
   or build it with `python tools/build.py dark-textures`.
2. In Thunderbird or Betterbird: **Add-ons and Themes** > gear icon > **Install Add-on From File…**

It asks for full access, because the normal add-on interface can color the
window frame but not add textures or restyle the panes. The code that needs it is
`dark-textures/api/implementation.js`.

It needs version 140 or later. Tested with Betterbird 153 on Windows, and with
Betterbird 140 and 153 and Thunderbird 162 and 163 beta on Linux. It has not been
tried on a Mac.

## Use

Choose **Tools > Dark Textures…**, or open the add-on's options in Add-ons and
Themes. Changes show at once. While it is on, it takes the place of the theme
chosen in Add-ons and Themes; switch it off to get that one back.

![Choosing a texture](docs/dark-textures/settings.png)

**Export…** and **Import…** carry the settings, with your picture, to another computer.

The settings survive removing and reinstalling the add-on, because there is a
copy in the profile folder: `dark-textures.json` and the folder `dark-textures`.
Delete those after removing the add-on if you want to start afresh.

## Develop

- `dark-textures/lib/theme.js`: the settings, and the colors and CSS made from them
- `dark-textures/lib/textures.js`: the built-in textures
- `dark-textures/api/`: loads the CSS and serves the texture
- `dark-textures/options/`: the settings page

```
npm test                                                                      # unit tests
python tools/build.py dark-textures && python tests/dark_textures.py [folder]  # in a real, invisible program
```

## Privacy

Nothing leaves your computer: the add-on makes no network connections. Your
settings and picture are stored in your profile only, unless you export them.

## Credits

Developed by Jeffrey Winn with Claude Code (Anthropic).

## License

[MIT](LICENSE)
