import axios from "axios";
import { getStoredToken } from "./auth";

const API_BASE = "/api";

function authHeaders(): Record<string, string> {
  const token = getStoredToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export interface CitationItem {
  number: number;
  document_id?: string;
  document_title: string;
  authors: string;
  page_number: number;
  passage: string;
}

export interface ActivatedConcept {
  name: string;
  type: string;
  description: string;
}

export interface KnowledgeRelationItem {
  source: string;
  target: string;
  relation_type: string;
  validation_status: string;
  evidence: string;
}

export interface KnowledgeEnrichmentInfo {
  is_enriched: boolean;
  activated_concepts: ActivatedConcept[];
  relations?: KnowledgeRelationItem[];
}

export interface DiagnosticsInfo {
  chunks_retrieved: number;
  okf_expanded_chunks?: number;
  retrieval_mode?: string;
  retrieval_latency_ms: number;
  synthesis_latency_ms: number;
  total_latency_ms: number;
  total_tokens: number;
  web_fallback_used: boolean;
}

export interface ResearchAskResponse {
  session_id: string;
  message_id: string;
  answer: string;
  citations: CitationItem[];
  conversation_summary?: string | null;
  knowledge_enrichment: KnowledgeEnrichmentInfo;
  diagnostics: DiagnosticsInfo;
}

export interface SessionSummary {
  id: string;
  title: string;
  collection_id?: string;
  created_at: string;
  updated_at: string;
  answer_preview: string;
  citations_count: number;
  has_summary?: boolean;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: CitationItem[];
  retrieval_metadata?: any;
  created_at: string;
}

export interface SessionDetail {
  id: string;
  title: string;
  collection_id?: string;
  conversation_summary?: string | null;
  created_at: string;
  messages: ChatMessage[];
}

export async function askResearch(
  question: string,
  collectionId?: string,
  sessionId?: string,
  enableWebDiscovery: boolean = false
): Promise<ResearchAskResponse> {
  const headers = authHeaders();
  const res = await axios.post(
    `${API_BASE}/research/ask`,
    {
      question,
      collection_id: collectionId || null,
      session_id: sessionId || null,
      enable_web_discovery: enableWebDiscovery,
    },
    { headers }
  );
  return res.data;
}

export async function fetchSessions(): Promise<SessionSummary[]> {
  const headers = authHeaders();
  const res = await axios.get(`${API_BASE}/research/sessions`, { headers });
  return res.data;
}

export async function fetchSessionDetail(sessionId: string): Promise<SessionDetail> {
  const headers = authHeaders();
  const res = await axios.get(`${API_BASE}/research/sessions/${sessionId}`, { headers });
  return res.data;
}

export type SuggestionMode = "auto" | "library" | "trending";

export interface SuggestionItem {
  question: string;
  tag: string;
  source: "library" | "trending_arxiv";
  arxiv_id?: string | null;
  paper_title?: string | null;
  published_at?: string | null;
}

export interface SuggestionsResponse {
  mode: "library" | "trending" | "unavailable";
  has_library_suggestions: boolean;
  items: SuggestionItem[];
}

export async function fetchSuggestions(params?: {
  collectionId?: string;
  mode?: SuggestionMode;
  refresh?: boolean;
}): Promise<SuggestionsResponse> {
  const headers = authHeaders();
  const query = new URLSearchParams();
  if (params?.collectionId) query.set("collection_id", params.collectionId);
  if (params?.mode) query.set("mode", params.mode);
  if (params?.refresh) query.set("refresh", "true");
  const qs = query.toString();
  const res = await axios.get(`${API_BASE}/research/suggestions${qs ? `?${qs}` : ""}`, { headers });
  return res.data;
}

export async function deleteSession(sessionId: string): Promise<void> {
  const headers = authHeaders();
  await axios.delete(`${API_BASE}/research/sessions/${sessionId}`, { headers });
}
