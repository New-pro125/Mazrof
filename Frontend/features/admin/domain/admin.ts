export type AdminUser = {
  id: string;
  username: string;
  status: boolean;
  email: string;
  bio: string;
  activeNow: boolean;
  phone: string;
};

export type AdminGroup = {
  id: string;
  groupSize: number;
  hasFilter: boolean;
  community: {
    name: string;
    privacy: boolean;
  };
};
