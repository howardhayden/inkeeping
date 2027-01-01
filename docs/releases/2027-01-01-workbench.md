# Main workbench release · January 1, 2027

[Open the workbench](https://inkeep.ing/) · [Staff guide](../STAFF_GUIDE.md) · [Rooms verification](2027-01-01-rooms.md)

The main site now links to the hosted Rooms workbench through **Team → Open IN KEEPING Rooms (new tab)**. Opening the link leaves the current workspace on the main site. The two sites use separate browser storage. See [moving a saved copy](../ROOMS.md#working-on-different-devices).

## Published build

[Pull request 33](https://github.com/howardhayden/inkeeping/pull/33) merged as [`f87d5321e8ec5f0f9856cf22b759802cd5ff7007`](https://github.com/howardhayden/inkeeping/commit/f87d5321e8ec5f0f9856cf22b759802cd5ff7007). Cloudflare deployed main-site version `dc7ae28e-6ac4-4861-aa4e-2cd801d3da18` at 13:59 UTC. The existing Rooms service stayed on version `d1eeba92-85f8-4173-a2c7-d95ba619c8fe`.

- [Production assurance](https://github.com/howardhayden/inkeeping/actions/runs/53148310502) and [CodeQL](https://github.com/howardhayden/inkeeping/actions/runs/53148310472) passed. All 396 unit and contract tests passed. The dependency audit reported zero known vulnerabilities.
- A clean rebuild matched the GitHub asset inventory. Checks covered all 17 public files, the missing-page response and 11 security headers per response. The comparison accounted separately for Cloudflare’s existing request-specific challenge script and crawler policy.
- The release retained a CycloneDX bill of materials with SHA-256 `d68d9ec67d2a88429479867c0999beb82507b681f345a4a1a91b2c3e6d9f55a8`. Its root license is [`LicenseRef-Hayden-Proprietary-1.1`](../../LICENSE).

## Browser checks

Fresh Chromium, Firefox and WebKit profiles each opened the Team link by keyboard at 320 and 1280 CSS pixels. All six checks reached a new Rooms tab with no opener, referrer, workspace parameter or invitation. The [accessibility record](../ACCESSIBILITY.md#main-site-rooms-link) distinguishes these checks from the earlier Safari and VoiceOver walkthroughs.

The [hosted room checks](2027-01-01-rooms.md) used synthetic data and separate browser processes on one Mac. A second physical device, campus networks and institutional shared drives still require direct testing. No independent accessibility or security certification is implied.
