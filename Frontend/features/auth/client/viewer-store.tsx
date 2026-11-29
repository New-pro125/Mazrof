import { create } from "zustand";

import type { useWhoAmIType, WhoAmI } from "../domain/viewer";

const useWhoAmI = create<useWhoAmIType>((set) => ({
  user: null,
  setWhoAmI: (newUser: WhoAmI) => set({ user: newUser }),
}));

export { useWhoAmI };
