# branded

A camera that stays blank until it sees a logo it knows. The price and the Australian company-tax share then float above the tag.

Point the lens at a shopfront, a garment, or a price tag and take a read. If the mark is one of the companies on file, a card is pinned to that spot:

- the ticket (the printed price when one is visible, otherwise a typical price you can nudge)
- how much of that ticket matches company tax paid in Australia

That share is company tax payable divided by the company’s Australian income, from the Tax Office company file for 2024–25. It is not GST.

## In this repo

- `src/components/lens.tsx` — the camera, and the card that only appears after a match
- `src/lib/brands.ts` — the companies and the tax figures
- `src/lib/scan.functions.ts` — sends one frame to be read, and asks where the tag sits in the picture

Logo reading uses a server-side `XAI_API_KEY`. Nothing is drawn for a frame that does not match.

## Loader

`loader.php` is the same kind of installer as the other sites. Upload that one file into an empty folder on the host, open it, and set a 6 to 12 digit PIN. It downloads this repository from GitHub. Open it again later and press Update. A backup is made first. `node_modules`, `.env`, and the PIN are left alone.

