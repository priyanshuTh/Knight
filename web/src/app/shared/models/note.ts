// edited_at appears after an edit, author_deleted once the author's account is gone
export interface Note {
  _id: string;
  username: string;
  text: string;
  created_at: string;
  edited_at?: string;
  author_deleted?: boolean;
}
