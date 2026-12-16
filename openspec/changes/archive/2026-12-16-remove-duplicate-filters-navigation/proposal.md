## Why

The header already opens discovery filters, so the bottom navigation repeats the same destination.

## What Changes

- Remove Filters from the bottom bar.
- Keep the header and existing deck shortcuts opening the same filter panel.

## Capabilities

### Modified Capabilities

- `discovery`: Specify the primary entry point for discovery settings.

## Impact

The React navigation changes; the filter panel, saved filters, and Android Back behavior stay the same.
