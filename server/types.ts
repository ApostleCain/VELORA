import type { Request } from "express";

export interface User {
  id: string;
  name: string;
  username: string | null;
  email: string;
  bio: string;
  role: "author" | "admin";
  created_at: string;
}

export interface AuthRequest extends Request {
  user?: User;
}
