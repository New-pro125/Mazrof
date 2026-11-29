export type WhoAmI = {
  user: {
    id: string;
    userType: string;
  };
};
export type useWhoAmIType = {
  user: WhoAmI | null;
  setWhoAmI: (newUser: WhoAmI) => void;
};
