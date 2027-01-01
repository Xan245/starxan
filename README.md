# StarXan Stream Deck plugins

Unofficial Stream Deck plugins for Star Citizen, by Xan245. Not affiliated with Cloud Imperium Games.

## Install
Download a `.streamDeckPlugin` file from Releases and double-click it. Needs Stream Deck 6.5 or later.

## Usage
Drag buttons from the **Exec Hangar** or **Hathor** category onto your deck. "Hold" means keep the key pressed for about half a second.

### Exec Hangar

| Button | Name | What it does | In use |
|:-:|---|---|:-:|
| <img src="docs/exechangar-icon-status.png" width="64"> | Hangar open/close timer | Countdown to the hangar opening or closing. Press to mute, hold to sync. | <img src="docs/exechangar-status.gif" width="64"> |
| <img src="docs/exechangar-icon-compact.png" width="64"> | Hangar compact | All five lights and the countdown on one key. Press to mute, hold to sync. | <img src="docs/exechangar-compact.gif" width="64"> |
| <img src="docs/exechangar-icon-light1.png" width="64"> | Hangar lights 1–5 | Press when the light has just turned green, hold when it has just gone out. | <img src="docs/exechangar-light.gif" width="64"> |
| <img src="docs/exechangar-icon-board.png" width="64"> | Compboard timer | 30-minute respawn. Press to start, hold to reset. | <img src="docs/exechangar-timer.gif" width="64"> |
| <img src="docs/exechangar-icon-blue.png" width="64"> | Blue key timer | 15-minute respawn. Press to start, hold to reset. | |
| <img src="docs/exechangar-icon-red.png" width="64"> | Red key timer | 30-minute respawn. Press to start, hold to reset. | |
| <img src="docs/exechangar-icon-purple.png" width="64"> | Ghost Arena Cryptokey Timer | 30-minute respawn. Press to start, hold to reset. | |
| <img src="docs/exechangar-icon-vault.png" width="64"> | Ghost Arena Vault Timer | Open 1 minute in every 21. Press as the door opens, then press to mute. Hold to reset. | <img src="docs/exechangar-vault.gif" width="64"> |

### Hathor

| Button | Name | What it does | In use |
|:-:|---|---|:-:|
| <img src="docs/hathor-icon-paf1.png" width="64"> | PAF-I to III alignment | Press for each stage of alignment. Hold while Unscouted to mark Aligned; otherwise hold steps back or resets. | <img src="docs/hathor-paf.gif" width="64"> |
| <img src="docs/hathor-icon-bat1.png" width="64"> | Battery I to III | Press: Garage, Collected, Inserted. Hold steps back. | <img src="docs/hathor-battery.gif" width="64"> |
| <img src="docs/hathor-icon-cpaf2.png" width="64"> | PAF compact | Alignment, then the battery, on one key. | <img src="docs/hathor-cpaf.gif" width="64"> |
| <img src="docs/hathor-icon-olp.png" width="64"> | OLP status | Press when the terminals are open, then once the card is printed. Counts inserted batteries. | <img src="docs/hathor-olp.gif" width="64"> |
| <img src="docs/hathor-icon-fire.png" width="64"> | Fire and cave timer | Press when the cave opens for a 2-hour countdown. Hold to reset. | <img src="docs/hathor-cave.gif" width="64"> |
| <img src="docs/hathor-icon-reset.png" width="64"> | Reset run | Hold to reset the status keys. The cave timer keeps running. | |

## Build from source
Run `python build.py`. The plugins are written to `dist/`.

## Credits
Executive hangar timing is read from [exec.xyxyll.com](https://exec.xyxyll.com/) by Xyxyll. Not endorsed by Xyxyll. If you'd like this changed, please open an issue.
