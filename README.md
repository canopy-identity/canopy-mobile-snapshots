# canopy-mobile-snapshots

The approved screen images of the Canopy mobile SDKs' embedded sign-in and
account forms. Each SDK draws every state of its forms in its tests and
compares the result with the images here, pixel by pixel.

## Layout

One folder per SDK and platform:

- `ios`: the iOS SDK
- `android`: the Android SDK
- `flutter-ios`: the Flutter SDK on iOS
- `flutter-android`: the Flutter SDK on Android

Inside each, an image is at `<variant>/<group>/<state>.png`, where
`<group>/<state>` is the state's name in the SDK's form catalog and the variant
is one of:

- `light` and `dark`
- `largest-text`: light at the largest text size
- `rtl`: light, with the forms' wording set right to left
- `brand`: light, in the look in `fixtures`

`rendered-with.txt` beside the variants records the tools, the system version
and the device the images were drawn with.

## Fixtures

`fixtures` holds a real Canopy API answer for an Environment whose branding is
fully customized: its theme, its branding, and its logo image. The brand variant
on every platform draws from these files, with the logo read from
`brand-logo.png` rather than the address in the answer. `fixtures/README.md`
says how they were captured.

## Pins

Each SDK repository pins the full commit of this repository its screens are
approved against, and its snapshot check compares against that commit. A
change here reaches an SDK only when the SDK moves its pin.

## Accepting an image

1. Draw the images with the SDK's own script, run from that SDK's checkout,
   into a checkout of this repository at `<path>`:
   - iOS: `Tests/Snapshots/snapshots.sh record <path>`
   - Android: `canopy-ui/snapshots/snapshots.sh record <path>`
   - Flutter: `test/snapshots/snapshots.sh record <path> [look]`, which
     records both `flutter-android` and `flutter-ios`, or only the look named
2. Rebuild the gallery with `node gallery/build.mjs`.
3. Open a pull request here with the changed images and the gallery.
4. In the SDK's pull request that changes the screens, set its pin to that
   commit.

## Gallery

`gallery/index.html` shows every state side by side on the four platforms, in
each variant, with each image's pixel size. It is for looking; it compares
nothing. Build it with `node gallery/build.mjs`, then open `gallery/index.html`
in a browser. It reads the images from this checkout, so rebuild it after
images are recorded; `node gallery/build.mjs --check` fails when it is out of
date.
