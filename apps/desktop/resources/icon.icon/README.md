# macOS app icon

`icon.json` is an Icon Composer asset. Light and dark appearances both use
`Assets/art.png` and a white fill on purpose: odela keeps the same white icon in
both appearances instead of letting macOS auto-darken a legacy `.icns`.

`Assets/art.png` is the foreground (black tile + white eyes) extracted from
`../icon-mac.png`. Do not add an inverted dark variant without a design change;
tinted appearance is intentionally not supported yet.

Packaging uses `mac.icon: icon.icon`; `icon.icns` remains for the DMG volume
icon and pre-macOS 26 fallback.
