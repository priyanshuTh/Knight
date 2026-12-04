// one account in the admin's list of users
export interface UserSummary {
  _id: string;
  username: string;
  name: string;
  email: string;
  admin: boolean;
  created_at: string;
}
