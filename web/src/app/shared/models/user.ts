import { Asset } from './asset';
import { Fix } from './exposure';

// one account in the admin's list of users
export interface UserSummary {
  _id: string;
  username: string;
  name: string;
  email: string;
  admin: boolean;
  created_at: string;
}

// all the API keeps on one user, apart from the password
export interface UserRecord extends UserSummary {
  // missing on accounts made before alert emails, and the API counts that as on
  email_alerts?: boolean;
  assets: Asset[];
  fixed: Fix[];
}
