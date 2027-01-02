import axios from "axios";
import { getStoredToken } from "./auth";

const API_BASE = "/api";

function authHeaders(): Record<string, string> {
  const token = getStoredToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export interface ConceptNode {
  id: string;
  identifier: string;
  label: string;
  type: string;
  description: string;
  confidence: number | null;
  key_facts: string[];
  limitations: string[];
  document_id?: string;
  document_title?: string | null;
  source_chunk_ids?: string[];
}

export interface ConceptEdge {
  id: string;
  source: string;
  target: string;
  source_id?: string;
  target_id?: string;
  label: string;
  relation_type: string;
  weight: number;
  evidence?: string;
  validation_status?: string;
  source_document_id?: string | null;
  target_document_id?: string | null;
  evidence_chunk_ids?: string[];
  is_cross_document?: boolean;
}

export interface KnowledgeGraphData {
  nodes: ConceptNode[];
  edges: ConceptEdge[];
  total_concepts: number;
  total_relations: number;
  git_commit_sha: string | null;
}

export interface ConceptItem {
  id: string;
  identifier: string;
  title: string;
  type: string;
  description: string;
  confidence: number | null;
  key_facts: string[];
  limitations: string[];
  created_at?: string;
}

export interface OKFFileItem {
  name: string;
  path: string;
  size_bytes: number;
  content_preview: string;
}

export interface OKFBundleItem {
  bundle_id: string;
  file_count: number;
  files: OKFFileItem[];
}

export async function fetchKnowledgeGraph(collectionId?: string): Promise<KnowledgeGraphData> {
  const headers = authHeaders();
  const params = collectionId ? { collection_id: collectionId } : {};
  const res = await axios.get(`${API_BASE}/knowledge/graph`, { headers, params });
  return res.data;
}

export async function fetchConcepts(search?: string): Promise<ConceptItem[]> {
  const headers = authHeaders();
  const params = search ? { search } : {};
  const res = await axios.get(`${API_BASE}/knowledge/concepts`, { headers, params });
  return res.data;
}

export async function fetchOKFFiles(): Promise<{ bundles: OKFBundleItem[] }> {
  const headers = authHeaders();
  const res = await axios.get(`${API_BASE}/knowledge/files`, { headers });
  return res.data;
}

