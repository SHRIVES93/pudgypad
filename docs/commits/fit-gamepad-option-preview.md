# Fit the interface-size preview on compact screens

## Problem

Gamepad editing added a visible option preview beside the size dropdown. On a narrow viewport it could expand the whole page horizontally.

## Decision

Position this field's preview beneath the top bar, bounded by its width. Preserve the full hint at TV size.

## Affected paths

The zoom control in web/src/styles.css and its shipped stylesheet. The gamepad select regression checks horizontal overflow at a 390-pixel viewport.

## Constraints

Keep the live option description, original focus target, and space for adjacent controls.

## Verification

The compact viewport and TV-size dropdown checks passed in Chromium using simulated standard gamepad input.
