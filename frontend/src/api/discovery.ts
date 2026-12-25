import axios from "axios";
import type { DocumentStatus } from "./library";
import { getStoredToken } from "./auth";

const API_BASE = "/api";

function authHeaders(): Record<string, string> {
  const token = getStoredToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export interface ArxivPaperResult {
  arxiv_id: string;
  title: string;
  authors: string[];
  abstract: string;
  published_at?: string;
  pdf_url: string;
}

export async function searchArxiv(query: string, maxResults: number = 10): Promise<ArxivPaperResult[]> {
  const headers = authHeaders();
  const res = await axios.get(`${API_BASE}/discovery/arxiv/search`, {
    headers,
    params: { query, max_results: maxResults },
  });
  return res.data;
}

export async function importArxivPaper(paper: ArxivPaperResult, collectionId?: string): Promise<DocumentStatus> {
  const headers = authHeaders();
  const res = await axios.post(
    `${API_BASE}/discovery/arxiv/import`,
    {
      arxiv_id: paper.arxiv_id,
      title: paper.title,
      authors: paper.authors,
      abstract: paper.abstract,
      collection_id: collectionId || null,
      fetch_full_pdf: true,
    },
    { headers }
  );
  return res.data;
}
