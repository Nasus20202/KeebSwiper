# Release artifacts

## Purpose

Publish installable desktop and Android builds from the same main-branch revision.

## Requirements

### Requirement: Complete native release

The release workflow SHALL run for pushes to main and support a manual run. It SHALL publish a verified signed universal Android APK, Linux AppImage, DEB and RPM installers, and Windows EXE and MSI installers.

#### Scenario: Publish installers

- **WHEN** the build jobs complete and exactly one installer of each expected type is present
- **THEN** the workflow publishes them together in a GitHub release tagged for the built main revision.

#### Scenario: Missing or invalid artifact

- **WHEN** Android signing or verification fails, or an expected installer is absent or duplicated
- **THEN** the workflow fails rather than publishing a partial release.

### Requirement: Android release version code

The Android release workflow SHALL derive the APK version code from its increasing workflow run number above the historical APK version code and keep the signing identity and display version unchanged.

#### Scenario: Build a later release

- **WHEN** a later release workflow run builds the APK
- **THEN** the APK version code is greater than the previous release workflow run's version code.
