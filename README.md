![Speedy YouTube Extension Icon](image/icon.png) **Speedy v2.0**
# YouTube Playback Speed Controller

A Chrome extension (Manifest V3) that upgrades YouTube and YouTube Shorts with sleek in-player playback speed controls, custom presets, per-channel speed memory, keyboard shortcuts, hold-to-boost, and speed-adjusted remaining watch time.

## Features

- **Glassmorphic In-Player Pill & Compact Mode**: Blends cleanly into YouTube's player controls, with an optional compact pill that expands on hover.
- **YouTube Shorts Support**: Adds a floating, non-intrusive speed pill directly on `/shorts/` videos.
- **Custom Speed Presets**: Add, remove, or reset your own speed presets (`0.25x` – `8x`) directly from the popup.
- **Remember Speed & Per-Channel Memory**: Automatically apply your last speed across videos, or save distinct speeds per YouTube channel.
- **Remaining Time at Current Speed**: Displays adjusted remaining watch time (`• 4:12 left`) beside the player timestamp whenever playback speed is not `1x`.
- **Keyboard Shortcuts + HUD Toast**:
  - `[` — Decrease speed by configurable step size
  - `]` — Increase speed by configurable step size
  - `\` — Toggle between `1x` and your last fast speed
- **Hold-to-Boost**: Hold `Z` (or `` ` ``, `X`, `Shift`) to temporarily boost playback speed (e.g. `2.5x`), then release to snap right back.
- **Modern Popup Control Center**: Live speed slider, step buttons, quick preset chips, feature toggles, preset/key settings, and instant site enable/disable without page reloads.

## Installation

1. **Download or Clone the Repository**:
   ```bash
   git clone https://github.com/yourusername/speedy-youtube-playback-control.git
   ```
2. **Install the Extension in Chrome**:
   - Open `chrome://extensions/` in Chrome.
   - Enable **Developer mode** in the top-right corner.
   - Click **Load unpacked** and select the `Speedy-Extension` folder.
3. **Enjoy**:
   - Open any YouTube video or Short to use the in-player speed bar, or click the Speedy toolbar icon to customize presets, shortcuts, and preferences.

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
