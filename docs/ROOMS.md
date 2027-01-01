# Live rooms

A room connects one host and up to three guests. Each guest needs a separate invitation. No browser privacy exception, camera, microphone, third-party discovery service or account is required.

## Working on different devices

Open [IN KEEPING Rooms](https://rooms.inkeep.ing/) on each device. From [the main site](https://inkeep.ing/), choose **Team → Open IN KEEPING Rooms (new tab)**. The new tab receives no opener, referrer, invitation or workspace from this link. You can use separate networks and normal browser privacy settings. No installation or server setup is needed. Both networks must allow secure WebSockets to this site. Use only information approved for this route. Keep patron data out.

**Already saved a desk on another site?** Each site and browser profile has its own local saves. On the original site, open the named copy and choose **Team → Manual handoff → Download backup**. Protect this plaintext file. On the Rooms site, open **Reports → Local workspaces → Workspace backup**. Choose **Review backup**, record your decision and save a named copy. Keep the original. Its local continuity anchor does not move with the backup.

## Choose a connection

| Where you work | Action | What carries the update |
| --- | --- | --- |
| Different devices, including on different networks | Use [rooms.inkeep.ing](https://rooms.inkeep.ing/) and choose **Create invitation**. | Cloudflare forwards encrypted frames in memory on the same site. |
| Two browsers or profiles on one computer | Open the included local preview in each. Choose **Create invitation**. | The loopback server forwards encrypted frames in memory. A loopback link only works on that computer. |
| Different devices with a common private HTTPS site | Both open the same private room server. Choose **Create invitation**. | A secure WebSocket to the site carries encrypted frames. This path avoids multicast discovery entirely. |
| Two tabs of the same browser profile | Choose **Invite another tab**. Open the link in that profile, on the same site and in the same storage partition. | [BroadcastChannel](https://developer.mozilla.org/en-US/docs/Web/API/Broadcast_Channel_API) carries encrypted frames inside the browser. This shares the browser's storage boundary. |
| Static hosting without a room server | Choose **Create invitation**. | WebRTC pairs directly on a reachable local network, using host candidates only. Networks that block local discovery can prevent pairing. |

The disclosure in **Team** identifies the route. A static site cannot add the private server automatically. A direct invitation never silently switches to a relay. If discovery fails, create a fresh invitation on the Rooms site or an approved private server, use another tab for a same-profile demonstration, or exchange a reviewed backup. Keep normal browser protections enabled. Never share the contents of a real invitation with support.

## Working through a handoff

1. **Host** — Save a named workspace. Check the records, notes, decisions and history. All of them go to the guest. Verify the recipient independently.
2. Open **Team**, fill in **Your role** and **Policy or ticket**, and check **Share saved changes** for this session. Read the route under **Live room**. Choose **Create invitation** for a second device. Send the private link to one guest over an approved private channel. It contains a secret and expires in ten minutes.
3. **Guest** — Open the link in a fresh tab. In **Team**, enter your role and policy reference and confirm the sharing permission. If you opened the site separately, paste the link under **Join with an invitation**. Choose **Prepare reply**. Give the reply only to the host over a private channel that lets the host verify who sent it. Keep the tab open.
4. **Host** — Paste that reply into **Guest reply** and choose **Connect guest**. This sends the saved workspace. Use **Invite another guest** for each additional person.
5. **Guest** — Review the incoming workspace and choose **Save as new unverified workspace** if appropriate. Check **Team → In this room** on both devices. Apply and save an edit to share it. Independent changes can merge under the session permission. Resolve conflicting fields together.

Keep the host tab open. For a shift change, confirm the new host has a current saved copy, close the old room, then have that person invite the team from their copy.

**Leave room** disconnects a guest. **Close room** disconnects everyone. Closing the tab ends its connections. Closing a room cannot recall copies, clear clipboards or delete links from a messaging service.

On the Rooms site each host–guest connection ends after 30 minutes without traffic or four hours in total. An interruption or service update can end it earlier. Save before stepping away. To resume, reopen your saved copies and pair again with a fresh invitation. The relay has no history or offline queue. Compare the latest saved revision on both desks after reconnecting.

## If a connection fails

1. Open [the Rooms homepage](https://rooms.inkeep.ing/) on each device before exchanging codes. If the browser cannot find the site or shows a certificate warning, stop. Keep HTTPS and browser protections enabled. Ask your network administrator to check [name resolution and TLS](DEPLOYMENT.md#rooms-connection-checks). Keep private invitations and replies out of support requests.
2. If both pages load, check the clock on each device. Save your work, reopen fresh pages on the same site and use **Create invitation**. An invitation for another tab only works within a single browser profile. Cancel and replace any invitation sent to the wrong person.
3. If the connection still fails, check whether both networks allow secure WebSockets to the Rooms site. Use an approved [manual handoff](TEAM.md) if the network blocks them.

## Connected roles

Open **Team → In this room** on any connected desk. The list identifies the host, each guest and your own seat. Guest numbers can change when someone leaves. Two people may use the same label. Check identities through a trusted channel.

Roles travel inside the ordered encrypted channel. Invitations and reply codes contain no role labels. After the first authenticated host transfer, each guest may send one role for its own connection. The host sends a separate roster to each guest and refreshes it on departure. A guest cannot supply an entire roster to the host. The host controls the list that other guests see. The labels confer no permissions, and a participant may misrepresent their role.

The app limits roles to 100 characters and rejects control characters, invisible formatting, unsupported punctuation, excess entries and contradictory seat assignments. Role messages use the same transfer counts and sequence checks as workspace updates. They do not change the last revision used for deltas. Leaving clears the live list on that desk. A role recorded as part of a workspace evidence decision remains with the saved evidence.

## Boundaries

Each guest gets a fresh 256-bit random key in a [URL fragment](https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Fragment). The app strips this fragment on startup and requires an explicit action to begin pairing. Anyone with the link can read the offer and prepare a reply. A valid reply proves link possession only. Participants in a direct WebRTC room may see each other’s network addresses.

Direct rooms use an ordered, reliable [WebRTC data channel](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Using_data_channels). For hosted, private-server and tab routes the invitation protects fresh, per-guest public keys. Web Crypto [derives a session key](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/deriveKey) using P-256 ECDH with a nonextractable private key. An authenticated reply carries a random 32-byte rendezvous tag. Both endpoints confirm possession of the session key before sharing any records. On a server route, the relay sees the tag, direction, traffic sizes, times and connection metadata including IP addresses. Invitations, plaintext roles and session keys stay out of that protocol. The site operator still controls the application code, so use a trusted host.

All three paths protect workspace messages with [AES-GCM](https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams) with random 96-bit IVs. Each update authenticates its sender direction and sequence within that connection. Each direction starts its workspace data with a full handoff. Subsequent encrypted deltas reuse the unchanged span of revision history from the previous ordered message when it saves space. Each new connection starts fresh. The receiver rebuilds the exact backup before validation. Frames are at most 16 KiB. The 26 MiB update limit and byte budget cover the reconstructed backup as well as the wire payload. It discards incomplete transfers on disconnect or after 30 seconds without another frame. Browser updates stay subject to workspace validation and conflict review. A guest waits for an authenticated host snapshot before sending. The host rejects earlier submissions. The host does not automatically forward unreviewed guest packets. Sending finishes when the browser queues the transfer. Check the receiving workspace before relying on a handoff.

Each connection allows a burst of 24 updates and 52 MiB of payload. Capacity replenishes at two updates and 4 MiB per second. The receiver checks these limits before allocating a transfer buffer. A malformed or excessive transfer closes that connection. Save local work and pair again, or use a file if the connection cannot keep up.

## Hosted relay limits

The Rooms site has no account directory or room list. Its Cloudflare Worker admits secure WebSockets only at `wss://rooms.inkeep.ing/__ik_room`. The document and catalog worker use `connect-src 'none'`. Only the dedicated browser transport worker gets the socket permission. The application forwards ciphertext in memory and writes no relay data to storage. Cloudflare can still process connection metadata. Anyone who receives a copy can keep it.

The hosted service has a shared cap of 64 sockets. Each host–guest pair uses two. Pending guests also use capacity. The [edge rate limit](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) is set to approximately 48 upgrade attempts per minute per source IP at each Cloudflare location. Shared networks may reach this limit together. If the service is busy, wait before retrying with a fresh invitation. Use a reviewed backup for work that cannot wait.

## Private HTTPS installation

Use a dedicated host on an access-controlled staff network with a trusted certificate and no unrelated cookies. This optional Node service implements neither staff identity nor tenant membership. Keep it off the public Internet. Apply normal network admission controls. The static Cloudflare release and the deferred hosted account design remain separate.

The private-room archive already contains the compiled client and the required WebSocket package. From its `inkeeping` directory use Node 22.13 or later. If running from the source checkout, first run `npm ci` and build with the intended `VITE_SITE_URL`. Supply the external HTTPS origin without a trailing slash, the concrete address of a private listening interface and the paths to the server certificate chain and private key. Keep credentials outside the application tree. Use a port accessible to the intended staff devices. An example with reserved addresses follows.

```sh
ROOM_ORIGIN=https://rooms.example.org:8443 \
ROOM_ADDRESS=192.0.2.12 \
ROOM_CERT=/secure/fullchain.pem \
ROOM_KEY=/secure/key.pem \
node scripts/room-server.mjs
```

The server requires TLS outside loopback and checks the exact Host, Origin and socket path. Use a single process for a room. The worker can connect only to the declared same-host socket. The page and catalog worker retain `connect-src 'none'`. There is no server-side history, reconnect queue or content logging. The relay caps connections at 64, restricts frame size and sender throughput, limits buffered writes, and closes idle pairs after 30 minutes. Restarting clears all in-memory connections and requires new invitations. A credentialed campus environment still needs an on-network trial and local security approval.

## Verification

Run `npm run release:check` with local loopback binding available. With Playwright Core and its browser installed, run `node --test --test-concurrency=1 tests/browser/{peer-room,room-keyboard,team-sync}.mjs`. Set `ENGINE=webkit` or `ENGINE=firefox` to change browser. The main test uses separate browser processes with their normal privacy settings. The tab test uses independent pages within one storage partition. An optional `TEST_MDNS=1` run of `peer-room.mjs` exercises only direct discovery on the current network.
