export const MAX_PACKAGE_FEATURES = 40;
export const MAX_FEATURE_LENGTH = 160;
export const FEATURE_SEPARATOR = ', ';

// A quote or invoice must fit every feature of a valid package, including separators.
export const MAX_ITEM_DESCRIPTION = MAX_PACKAGE_FEATURES * MAX_FEATURE_LENGTH
  + (MAX_PACKAGE_FEATURES - 1) * FEATURE_SEPARATOR.length;
