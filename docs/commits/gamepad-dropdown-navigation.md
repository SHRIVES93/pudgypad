# Navigate and edit dropdowns from a gamepad

## Problem

A focused dropdown consumed every direction, even at its first and last options. Players could change values just by trying to move to the next control.

## Decision

Use spatial navigation until the player presses A. Show the candidate option while editing and commit a single change on A. B cancels. Relinquish the edit on focus changes, keyboard or pointer use, capture, or disconnection.

## Affected paths

The browser navigation poll owns the editing state. The footer and user guide explain the controls. The Playwright regression exercises the top-bar size control at 200%, including moving past it in both directions.

## Constraints

Keep native keyboard and pointer input, dialog cancellation, and exclusive calibration capture. Previewing an option must leave application settings alone.

## Verification

Browser typecheck and build passed, all 31 browser unit tests passed, and the Chromium gamepad dropdown regression passed with a simulated standard pad. Physical controller testing remains pending.
