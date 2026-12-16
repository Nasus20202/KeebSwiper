## ADDED Requirements

### Requirement: Android release version code

The Android release workflow SHALL derive the APK version code from its increasing workflow run number above the historical APK version code and keep the signing identity and display version unchanged.

#### Scenario: Build a later release

- **WHEN** a later release workflow run builds the APK
- **THEN** the APK version code is greater than the previous release workflow run's version code.
