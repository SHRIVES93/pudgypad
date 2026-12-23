# Compare reviewed setup actions by identity

## Problem

Changing a sentence in a setup plan could invalidate a review or affect whether a remaining setup action was permitted.

## Decision

Represent each step with a stable action ID and its arguments. Render existing labels for the CLI, native interface and browser. Compare the structured steps during revalidation, service reload and post-install checks.

## Affected paths

quicksetup.Plan now stores steps. Browser and native setup tests construct semantic plans and exercise the same public summaries.

## Constraints

Retain device identity, service state, settings, rollback, revision and fresh-review checks. A different action or target requires review even when its description is identical.

## Verification

Focused quick setup (43), browser API (74), and quick GUI (11) tests passed. The home GUI group ran seven with five display-dependent skips. Tests cover both copy-only edits and changed action arguments.
