/** A person's name as lists show it, with the birth year if known, so two
 * people with the same name can be told apart: "Ben Weiss (b. 1950)". */
export const personLabel = (p) => (p.birth_year == null ? p.name : `${p.name} (b. ${p.birth_year})`)

/** Sort order for those lists: by name, then oldest first. */
export const byNameThenBirth = (a, b) =>
  a.name.localeCompare(b.name) || (a.birth_year ?? Infinity) - (b.birth_year ?? Infinity)
