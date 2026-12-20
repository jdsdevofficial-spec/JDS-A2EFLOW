"use client";

import { useSyncExternalStore } from "react";
import { listKeyProfiles, subscribeKeyProfiles } from "../lib/keyProfiles";

export function useKeyProfiles() {
  return useSyncExternalStore(subscribeKeyProfiles, listKeyProfiles, () => []);
}
