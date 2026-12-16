## MODIFIED Requirements

### Requirement: Android release version code

The Android release workflow SHALL assign a code above the historical APK version code using the built commit's first-parent history length. The signing identity and display version SHALL remain unchanged. The workflow SHALL serialize publication and skip commits that are no longer the main tip.

#### Scenario: Build a later release

- **WHEN** a subsequent commit on main builds the APK
- **THEN** the APK version code is greater than its first parent's version code.

#### Scenario: Rerun a release

- **WHEN** a release is rerun
- **THEN** the same commit gets the same version code and does not replace the latest release if main has advanced.
