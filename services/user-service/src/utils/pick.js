/** Copy only the listed keys that are actually present. Used so a request body can never set other fields. */
export const pick = (source, keys) =>
  Object.fromEntries(keys.filter((key) => source?.[key] !== undefined).map((key) => [key, source[key]]));
