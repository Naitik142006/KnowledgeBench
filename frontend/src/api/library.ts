import axios from "axios";
import { getStoredToken } from "./auth";

const API_BASE = "/api";

function authHeaders(): Record<string, string> {
  const token = getStoredToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export interface CollectionItem {
  id: string;
  name: string;
  description?: string;
  document_count: number;
  created_at: string;
  updated_at: string;
}

export interface DocumentItem {
  id: string;
  title: string;
  authors: string;
  abstract: string;
  publication_year?: number;
  source_type: string;
  source_identifier?: string;
  content_scope?: "full_text" | "abstract_only";
  chunk_count: number;
  processing_status: string;
  error_message?: string;
  collection_ids: string[];
  created_at: string;
}

export interface DocumentStatus {
  id: string;
  title: string;
  processing_status: string;
  chunk_count: number;
  error_message?: string;
  progress_pct: number;
  content_scope?: "full_text" | "abstract_only";
}

export async function fetchCollections(): Promise<CollectionItem[]> {
  const headers = authHeaders();
  const res = await axios.get(`${API_BASE}/collections`, { headers });
  return res.data;
}

export async function createCollection(name: string, description?: string): Promise<CollectionItem> {
  const headers = authHeaders();
  const res = await axios.post(`${API_BASE}/collections`, { name, description }, { headers });
  return res.data;
}

export async function deleteCollection(id: string): Promise<void> {
  const headers = authHeaders();
  await axios.delete(`${API_BASE}/collections/${id}`, { headers });
}

export async function fetchDocuments(collectionId?: string): Promise<DocumentItem[]> {
  const headers = authHeaders();
  const params = collectionId ? { collection_id: collectionId } : {};
  const res = await axios.get(`${API_BASE}/documents`, { headers, params });
  return res.data;
}

export async function uploadDocument(file: File, collectionId?: string, title?: string): Promise<DocumentStatus> {
  const headers: Record<string, string> = {
    "Content-Type": "multipart/form-data",
    ...authHeaders(),
  };

  const formData = new FormData();
  formData.append("file", file);
  if (collectionId) formData.append("collection_id", collectionId);
  if (title) formData.append("title", title);

  const res = await axios.post(`${API_BASE}/documents/upload`, formData, { headers });
  return res.data;
}

export async function getDocumentStatus(id: string): Promise<DocumentStatus> {
  const headers = authHeaders();
  const res = await axios.get(`${API_BASE}/documents/${id}/status`, { headers });
  return res.data;
}

export async function deleteDocument(id: string): Promise<void> {
  const headers = authHeaders();
  await axios.delete(`${API_BASE}/documents/${id}`, { headers });
}

export async function reprocessDocument(id: string): Promise<DocumentStatus> {
  const headers = authHeaders();
  const res = await axios.post(`${API_BASE}/documents/${id}/reprocess`, {}, { headers });
  return res.data;
}

