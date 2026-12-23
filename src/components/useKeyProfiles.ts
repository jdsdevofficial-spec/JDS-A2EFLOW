"use client";

import { useSyncExternalStore } from "react";
import { listSelectableKeyProfiles, subscribeKeyProfiles } from "../lib/keyProfiles";

export function useKeyProfiles() {
  return useSyncExternalStore(subscribeKeyProfiles, listSelectableKeyProfiles, () => []);
}
