# Verify Decky matrix jobs before publishing

## Problem

The release-channel publisher looked for the retired single Decky job even
when the exact-commit Linux package run passed both current Decky jobs.
That prevented scheduled nightlies from being published.

## Decision

Require both exact Node 22 and Node 24 job names. Only accept the legacy
name for a strict ancestor of the matrix introduction. Report the specific
missing jobs to make future workflow changes easier to diagnose.

## Affected paths

- `tools/publish_channels.py`: job validation for nightly and stable.
- `tests/test_release_channels.py`: publication and legacy regressions.

## Constraints

Keep exact-commit and successful-run checks, all package and AppImage
requirements, artifact verification, and stable acceptance intact.
Do not change scheduling, release assets, or hardware claims.

## Verification

- `python3 -B -m unittest discover -s tests -p test_release_channels.py -q`:
  33 passed, including missing and failed matrix members and legacy ancestry.
- Compared the real v0.32.0 commit with the matrix introduction; GitHub
  reported the introduction ahead of that historical tag.
- No hardware testing; the change affects publication only.
