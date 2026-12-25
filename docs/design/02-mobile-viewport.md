# Mobile viewport and installation

T003 · SYS-001 and initial REQ-001 · [Layout rules](01-design-system.md#4-layout-and-navigation) · [Device evidence](../implementation-plans/T003-verification.md#mobile-shell-checks)

## What a new route inherits

The [root document](../../apps/web/src/routes/__root.tsx) wraps every route in one normal-flow `.app-shell`. Background colour extends to the screen edges. Readable content and actions stay inside them. Do not position content by device name, screen resolution, status-bar height or an assumed notch size.

| Boundary       | Shared behaviour                                                                                                                                         | Reason                                                                                                                                                                                 |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Top            | Default iOS status bar, light page and matching theme colour. Add 16 CSS px inside any remaining top inset.                                              | If the browser already excludes the status bar, its inset can be zero. A second guessed status-bar height would waste space.                                                           |
| Left and right | Add each physical inset separately to a 16 px gutter, increasing to 24 px at 48 rem and 32 px at 64 rem.                                                 | A cutout, curved corner or landscape toolbar can affect one edge independently. Centre work inside the resulting rectangle, not across the hardware display.                           |
| Bottom         | Add 16 px to the larger of current and maximum bottom inset, falling back to zero where unsupported.                                                     | Chrome can retract browser chrome over the gesture area. A modest stable reserve avoids moving the last action whenever the toolbar moves. This is not an estimate of keyboard height. |
| Height         | Minimum 100dvh, with 100vh fallback; no fixed page height, body scroll lock or orientation lock.                                                         | Short screens can scroll to the final control. A minimum height is not a cap.                                                                                                          |
| Keyboard       | Ask supporting engines to resize the layout. If only the visible viewport shrinks, add temporary scroll space and bring a clipped field into view.       | iOS Home Screen mode can otherwise leave the last field behind the keyboard. Native scrolling remains available.                                                                       |
| Zoom           | No maximum scale or user-scalable restriction. Inputs use the shared base text size. The keyboard helper does not reposition the page during pinch zoom. | A smaller visual viewport does not always mean a keyboard is present.                                                                                                                  |

The [global stylesheet](../../apps/web/src/styles.css) exposes physical `--safe-*` insets, `--edge-*` insets **including** gutters, `--bottom-reserve` and `--page-gutter`. Use the normal document flow first. Set a route-specific maximum width, not another pair of device gutters. The narrow sign-in column and its form/card styling are scoped to `.access-page`; they are not defaults for future order pages.

**Fixed or portalled UI is an exception.** An element fixed to the viewport does not inherit the shell's padding as a positioning constraint. A full-width bar may paint to the edge, but its controls need the appropriate edge variables. Reserve its occupied height in the scrolling content and scroll padding once. Never stack two bottom bars. A drawer with its own scroll container must handle focus within that container. Test such components when introduced; none were added here.

## Platform decisions

- [WebKit's safe-area guidance](https://webkit.org/blog/7929/designing-websites-for-iphone-x/) explains why `viewport-fit=cover` needs four independent insets. [Apple's status-bar reference](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariHTMLRef/Articles/MetaTags.html) distinguishes the default from a translucent overlay. Use the default; never rely on controlling the OS icons or bar height.
- [Chrome's Android edge-to-edge guide](https://developer.chrome.com/docs/css-ui/edge-to-edge) distinguishes browser UI, status bars, three-button navigation and gesture navigation. For a future fixed footer, use the guide's maximum-inset reserve plus dynamic bottom offset rather than animating padding. Native Android window flags and iOS UIKit constraints are not PWA settings.
- The [viewport meta reference](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/meta/name/viewport) and [VisualViewport API](https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport) describe the two viewport sizes. The [keyboard helper](../../apps/web/src/ui/viewport.ts) handles focus and size changes, checks again after native panning, and ignores resize events with unchanged dimensions. In the simulator, visual offset could mirror the page scroll after rotation. Subtracting both made the page oscillate; the helper instead checks the field's visible rectangle at unit scale.
- [WebKit Home Screen apps](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) and [manifest identity](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/id): the [manifest](../../apps/web/public/manifest.webmanifest) explicitly retains the previous implicit ID, `/settings`. Keep that ID even if the launch URL changes. Scope is the same origin's root, display is standalone, orientation unrestricted. Apple touch and Android maskable icons are supplied. The browser and OS control the actual install interface.
- [Offline fallback](../../apps/web/public/offline.html) is deliberately self-contained, with equivalent inset and zoom rules. The [worker](../../apps/web/public/sw.js) serves it on failed same-origin navigations to the current app routes only. Extend the navigation allowlist for new routes without catching APIs or private files. It never queues writes or caches records. Old tabs may finish before a new worker activates.

## Regression checks

Use [the setup guide](../../README.md) with synthetic records. Run `pnpm test:browser viewport.spec` against the configured APP_ORIGIN. The [tests](../../apps/web/tests/viewport.spec.ts) exercise zero insets, a tall top inset, gesture navigation, either side cutout, symmetric landscape insets, the offline page, identity, keyboard overlap and pan feedback. The numeric fixtures are stress cases, not a device database.

For a USB-connected Android phone, check `adb devices -l` and target the single physical device with `adb -d` when an emulator is also running. For this local build:

```sh
adb -d reverse --no-rebind tcp:3317 tcp:3317
adb -d shell am start -a android.intent.action.VIEW -d http://localhost:3317/settings -p com.android.chrome
```

Use the same localhost port as APP_ORIGIN. Recreate the mapping after reconnecting if needed. Remove only this mapping with `adb -d reverse --remove tcp:3317`. An installed icon does not host the app: without the Mac and USB mapping it needs a reachable trusted HTTPS deployment. Do not expose PostgreSQL, S3 or the development server.

Repeat the following on a small rectangular screen, compact notch, Dynamic Island and Android cutout. Check portrait and both landscape directions with toolbars expanded and collapsed. Launch from browser and Home Screen. Focus the last field, rotate with the keyboard open, dismiss it and verify the last action remains reachable. Check a fresh offline navigation and reconnect. Keep real hardware, simulator observations and synthetic inset tests separate.
