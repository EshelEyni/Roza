// Declare new restricted features here. An empty role list disables a feature.
// "demo" is the role of temporary guest accounts created by "Try the demo".
const featureRoles = {
  reader: ["admin", "user", "demo"],
  writingStudio: ["admin", "user", "demo"],
  readerUpload: ["admin", "user", "demo"],
  aiUnlimited: ["admin"],
  aiNarration: ["admin"],
  bookReviews: ["admin"],
  studioPublishing: ["admin"],
  stagingRoom: ["admin"],
  devBoard: ["admin"],
  localAudiobooks: ["admin"],
} satisfies Record<string, readonly string[]>;

export type Feature = keyof typeof featureRoles;

export function canAccessFeature(feature: Feature, roles: unknown): boolean {
  return Array.isArray(roles) && featureRoles[feature].some(role => roles.includes(role));
}
