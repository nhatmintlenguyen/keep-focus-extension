# Pomodoro & Blocking Sites

A Firefox extension that runs a Pomodoro timer and blocks distracting websites during focus sessions.

## Firefox Setup

Firefox release builds require extensions to be signed before they can be installed permanently. During development, you can load the extension temporarily. For permanent local use, submit it to Mozilla Add-ons as an unlisted/self-distributed extension, download the signed `.xpi`, then install that file in Firefox.

## Temporary Development Install

Use this when you are still editing the extension.

1. Open Firefox.
2. Go to `about:debugging#/runtime/this-firefox`.
3. Click `Load Temporary Add-on`.
4. Select this project's `manifest.json`.
5. Open the extension popup from the toolbar and start a focus session.

Temporary add-ons are removed when Firefox restarts. This is expected.

## Permanent Local Install

Use this when you want the extension to stay installed after restarting Firefox or your computer.

### 1. Check the Manifest

The Firefox manifest needs these fields:

```json
"browser_specific_settings": {
  "gecko": {
    "id": "pomodoro-blocking-sites@example.com",
    "data_collection_permissions": {
      "required": ["none"]
    }
  }
}
```

The `id` keeps the extension identity stable across versions. The `data_collection_permissions` field tells Firefox that this extension does not collect or transmit personal data outside the extension.

For Firefox, the background script should use:

```json
"background": {
  "scripts": ["background.js"]
}
```

### 2. Increase the Version for Updates

Each new upload to Mozilla Add-ons needs a new version number in `manifest.json`.

Example:

```json
"version": "1.0.1"
```

### 3. Build the Upload Zip

Run this from the project directory:

```bash
zip -r pomodoro-blocking-sites.zip manifest.json background.js popup.html popup.js setting.html settings.js blocked.html icon16.png sounds
```

Do not zip the parent folder. The `manifest.json` file must be at the root of the zip.

### 4. Submit for Signing

1. Go to `https://addons.mozilla.org/developers/`.
2. Sign in with your Mozilla account.
3. Click `Submit a New Add-on` or open the existing `Pomodoro & Blocking Sites` add-on.
4. Choose the self-distribution/unlisted option. Do not choose public listing unless you want it to appear on addons.mozilla.org.
5. Upload `pomodoro-blocking-sites.zip`.
6. If asked whether you use minifiers, bundlers, code generators, or build tools, choose `No` for this project.
7. Wait for validation/signing to complete.

### 5. Download the Signed XPI

After Mozilla signs the version, open the add-on's version page in the Developer Hub and download the signed `.xpi` file.

It may have a name similar to:

```text
pomodoro_blocking_sites-1.0.xpi
```

### 6. Install the Signed XPI

1. Open Firefox.
2. Go to `about:addons`.
3. Click the gear icon.
4. Choose `Install Add-on From File...`.
5. Select the signed `.xpi` file.
6. Confirm the install prompt.

The extension should now stay installed after Firefox or your computer restarts.

## Testing the Block Page

1. Open the extension popup.
2. Start a focus session.
3. Visit a blocked site such as `youtube.com` or `facebook.com`.
4. Firefox should redirect the tab to `blocked.html`.

You can edit the default blocked sites in `background.js`:

```js
const DEFAULT_BLOCKED_SITES = [
    "facebook.com",
    "youtube.com",
    "instagram.com",
    "x.com",
    "tiktok.com"
];
```

## Notes

- Self-distributed/unlisted add-ons are not public on addons.mozilla.org.
- If you upload a new version, update the `version` field first.
- If Firefox reports that the add-on is unsigned, you probably installed the zip or an unsigned XPI instead of the signed XPI from Mozilla.
- If you edit the extension after signing it, rebuild the zip, upload a new version, and download a newly signed XPI.
