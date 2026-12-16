## Context

The header and bottom bar currently select the same Filters screen.

## Goals / Non-Goals

Remove the duplicated bottom entry without changing filter controls, persistence, or how the screen returns to Swipe.

## Decisions

List only visible bottom destinations in the bottom navigation component and retain Filters as an internal screen selected by the existing shortcuts.

## Risks / Trade-offs

The header icon is the primary entry point, but the empty deck's filter shortcut remains available.
