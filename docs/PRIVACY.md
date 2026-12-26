# Privacy

**What the app keeps.** Your add-ons, Library, watch history (Continue Watching and resume points, including which stream played last) and settings. All of it is in this device's localStorage under keys that start with `cj.`. Settings > Privacy turns history off, clears it, or resets the whole app.

**What the app sends, and to whom.**

| Recipient | What | When |
| --- | --- | --- |
| Each add-on you install | Requests for its lists, details, streams and subtitles, including the title's id and your search words | When you browse, search, open a title or press Find streams |
| Image hosts named by add-ons | Requests for posters and backgrounds | When they are shown |
| The streaming server you set | The torrent's info hash, file number and trackers | When you play a torrent |
| The video host of a stream | The video request | When you play it |

Each of them sees your IP address, as any website does. The app sends no cookies, no account, no device id, no analytics and no telemetry. Pages are sent with `no-referrer`.

**Torrent peers** can see the IP address of the device running the streaming server, not the TV's. Playing torrents is off until you turn it on.

**Hosting the browser version.** If you host `dist/web` on a web host, that host may log visitors' IP addresses; say so in the host's privacy note before making it public.
