# Android navigation

## Purpose

Handle Android system Back inside the app before exiting it.

## Requirements

### Requirement: System Back priority

Android System Back SHALL close Details first, dismiss an open reset confirmation next, and return from a secondary screen to Swipe before exiting.

#### Scenario: Return from another screen

- **WHEN** the user presses System Back with no Details or reset confirmation open and is not on Swipe
- **THEN** the app returns to Swipe without exiting.

#### Scenario: Exit from the deck

- **WHEN** the user presses System Back on Swipe with no Details or reset confirmation open
- **THEN** the app exits.
