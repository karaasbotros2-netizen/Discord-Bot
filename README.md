# Ryanair | ATC24 Discord Bot

## Setup

1. Copy `.env.example` to `.env` and set `DISCORD_BOT_TOKEN` to the bot token. The legacy `DISCORD_TOKEN` name is still accepted.
2. In the Discord Developer Portal, enable the **Server Members Intent** and **Message Content Intent** for the bot.
3. Give the bot access to the server and to audit-log channel `1575325257147875348`, including **View Channel**, **Send Messages**, and **Embed Links**.
4. Give the bot **View Channel**, **Read Message History**, **Send Messages**, and **Embed Links** in flight-request channel `1575299636673912932`.
5. Run `npm start`. The bot registers `/fileflight`, `/logflight`, and `/history`, and publishes separate 12-flight Project Flight and 12-flight PTFS boards in the flight-request channel when it connects. `/fileflight` saves a user's callsign, departure ICAO, arrival ICAO, and aircraft type; `/logflight` accepts matching filed details and stores the completed log; `/history` shows a user's 10 most recent logs and optionally accepts a `user` selection. Keep it online for buttons, flight-plan validation, and flight history to work.

Users with the **Manage Messages** permission can use `?dm <user mention or ID> <message>` to send a direct message, `?dmhistory` to receive the 10 most recent server DM records privately, and `?purge <number>` to delete up to 100 recent messages. DM history is stored in `dmhistory.json`.

The audit channel receives guild slash-command usage, human message edits and deletions (with cached original text and attachment details), and member nickname/profile changes Discord delivers to the bot. Message content and deletion details may be unavailable when a message was not cached. Discord does not provide bots a complete event stream for users changing their global profile, so those changes cannot always be logged.

The flight board's ICAO choices are drawn from the [PFData approved Project Flight airport codes](https://github.com/devhykka/pfdata/blob/main/.github/workflows/concatenate_runways.yml). The [openCharts Project Flight project](https://github.com/Coral-Reef-Studios/opencharts#whats-inside) describes a 16-airport set for the game.

## Radar map

The radar uses a cleaned PTFS world-map image in `data/world-map-assets`, with airport labels omitted. Aircraft are projected from the nearest airport anchor using a local pixels-per-nautical-mile scale; this avoids the large errors from treating the illustrative map as one globally linear or spline-warped chart. Most anchor pixels are based on measurements in [AutoATC's 365Radar reference](https://github.com/firstofakind935-dev/AutoATC/blob/754e8a77facebdb40cc6f03868d23da51acc531b/monitor/public/365radar/src/data/worldMapAnchors.js), transferred to the bundled image by image registration. ISAU and ISKP retain approximate island positions because their reference anchors mapped into open water. Airport coordinates are from [ptfs-navdata](https://github.com/awdev1/ptfs-navdata), licensed CC BY-NC 4.0; the radar displays attribution in the UI. This remains a raster overview, so it blurs on deep zoom and positions farther from an anchor are approximate. **CALIBRATE MAP** switches to manually entered control points.

The **GROUND** and **TOWER** views include scalable airport ground charts for the nine configured airports in `public/airport-charts`. The charts are provided by [Treelon/ptfs-charts](https://github.com/Treelon/ptfs-charts) under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/); they are included unmodified and credited in the UI. They are still not registered to live PTFS coordinates, so aircraft remain hidden on those charts until reliable chart-to-stud control points are available. When the 24data connection is down or no supported update arrives for 10 seconds, the radar displays a blurred loading state while waiting for fresh data.
