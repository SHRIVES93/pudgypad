# Describe the Pro 3 connection from a single hardware snapshot

## Problem

The browser and host separately interpreted receiver IDs, dock state and gamepad availability. The Pro 3 layout review also described a display refresh when the configured gesture would send an HDMI input request.

## Decision

Have the host report the state and available actions on each recognized receiver. Reuse that check before saving an explicitly requested active binding and in the receiver-only wake and sleep paths. Describe the configured Home + X action and include its route in the reviewed plan.

## Affected paths

The browser devices and profile APIs use pro3.capability and pro3.receiver. The layout review reads the same CEC target as the manual refresh handler. Host tests cover changed hardware and HDMI routes.

## Constraints

Preserve regular manual profile saves, exact port selection, profile revisions, and independent checks for wake, picture and audio. Discovery never changes controller or PC settings.

## Verification

The focused browser API (73), CEC (25), and quick setup (42) tests passed. The Pro 3 suite ran 35 tests with one skip. Hardware and TV input switching require a physical trial.
