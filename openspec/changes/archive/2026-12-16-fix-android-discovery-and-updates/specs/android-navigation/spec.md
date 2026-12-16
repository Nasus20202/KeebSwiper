## ADDED Requirements

### Requirement: Focus-independent physical Back dispatch

The Android activity SHALL dispatch an uncancelled physical Back key through the app Back dispatcher before the focused view handles it.

#### Scenario: A YouTube player has focus

- **WHEN** the user presses the physical Back key while a YouTube player has focus
- **THEN** the system Back navigation priority applies instead of sending Back to the player.
