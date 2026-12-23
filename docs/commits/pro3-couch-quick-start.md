# Open Big Picture from the couch with a Pro 3

## Problem

First setup required choosing a model and working through optional settings before launching Steam. Returning to Home offered the setup wizard again, even when the same saved controller was connected.

## Decision

Use the host’s Pro 3 capabilities to offer a short path on Home. Capture one fresh press and release, confirm an unidentified browser pad, save the exact receiver under the current profile revision, and focus the play button. A normal Home launch checks the saved profile and active receiver without changing field observations. Keep advanced Pro 3 layouts and timed shortcut testing in their own component.

## Affected paths

CouchSetup, App, Pro3Controls, Wizard, browser types and styles implement the player flow. The browser API handles the guarded play request. The getting-started guide, controller guide, API and architecture references document the path. Ship the offline browser bundle with these changes.

## Constraints

Keep the original wizard available, preserve existing labels, require explicit choices for ambiguous connections, and keep Steam launch separate from proof of input, TV recovery or wake. Connecting or docking a pad never applies optional settings.

## Verification

Browser typecheck, build and all 31 unit tests passed. Simulated gamepad tests exercised the first visit and one-selection return at 200% in Chromium and Firefox. Coverage includes generic browser identity, conflicting profiles, multiple receivers, undocking, unplugging, and cancellation. The host API suite passed 75 tests including unchanged saved observations during normal play. Testing the physical Pro 3, TV and Steam on CachyOS is still pending.
