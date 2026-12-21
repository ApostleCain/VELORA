export interface User {
  id: string;
  name: string;
  username: string | null;
  email: string;
  bio: string;
  role: "author" | "admin";
  createdAt: string;
}

export interface Book {
  id: string;
  title: string;
  subtitle: string;
  authorName: string;
  authorBio: string;
  authorId: string;
  description: string;
  genre: string;
  language: string;
  tags: string[];
  coverUrl: string;
  fileType: "pdf" | "epub";
  status: "draft" | "published";
  allowDownload: boolean;
  featured: boolean;
  reads: number;
  publishedAt: string | null;
  createdAt: string;
}

export interface ApiError extends Error {
  status?: number;
}
