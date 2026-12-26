import React, { useState, useEffect, useRef } from "react";
import { motion } from "framer-motion";
import {
  fetchCollections,
  createCollection,
  deleteCollection,
  fetchDocuments,
  uploadDocument,
  deleteDocument,
  reprocessDocument,
} from "../api/library";
import type {
  CollectionItem,
  DocumentItem,
} from "../api/library";
import { searchArxiv, importArxivPaper } from "../api/discovery";
import type { ArxivPaperResult } from "../api/discovery";
import { useToast } from "../components/ui/ToastProvider";
import { useAuthStore } from "../store/useAuthStore";

function getDocBadge(doc: DocumentItem): string {
  if (doc.source_type === "arxiv") return "arXiv";
  const lower = (doc.title || "").toLowerCase();
  if (lower.endsWith(".docx")) return "DOCX";
  if (lower.endsWith(".txt")) return "TXT";
  if (lower.endsWith(".pdf")) return "PDF";
  return doc.source_type ? doc.source_type.toUpperCase() : "Paper";
}

export const LibraryPage: React.FC = () => {
  const { showToast } = useToast();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isAuthLoading = useAuthStore((s) => s.isLoading);
  const openAuthModal = useAuthStore((s) => s.openAuthModal);
  const [activeTab, setActiveTab] = useState<"documents" | "discover" | "collections">("documents");

  // State: Collections
  const [collections, setCollections] = useState<CollectionItem[]>([]);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>("");
  const [newColName, setNewColName] = useState("");
  const [newColDesc, setNewColDesc] = useState("");
  const [isCreatingCol, setIsCreatingCol] = useState(false);

  // State: Documents
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [searchDocQuery, setSearchDocQuery] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // State: Discover Papers
  const [arxivQuery, setArxivQuery] = useState("");
  const [isSearchingArxiv, setIsSearchingArxiv] = useState(false);
  const [arxivResults, setArxivResults] = useState<ArxivPaperResult[]>([]);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [importedIds, setImportedIds] = useState<Set<string>>(new Set());
  const [importTargetCollectionId, setImportTargetCollectionId] = useState<string>("");

  // Load initial data only when signed in
  useEffect(() => {
    if (isAuthLoading) return;
    if (!isAuthenticated) {
      setCollections([]);
      setDocuments([]);
      setSelectedCollectionId("");
      setArxivResults([]);
      return;
    }
    loadCollections();
    loadDocuments();
  }, [isAuthenticated, isAuthLoading]);

  const loadCollections = async () => {
    try {
      const data = await fetchCollections();
      setCollections(data);
    } catch (err: any) {
      console.error("Failed to load collections:", err);
    }
  };

  const loadDocuments = async (colId?: string) => {
    try {
      const data = await fetchDocuments(colId || undefined);
      setDocuments(data);
    } catch (err: any) {
      console.error("Failed to load documents:", err);
    }
  };

  // Poll processing documents
  useEffect(() => {
    const hasProcessing = documents.some((d) => d.processing_status !== "ready" && d.processing_status !== "error");
    if (!hasProcessing) return;

    const interval = setInterval(() => {
      loadDocuments(selectedCollectionId);
    }, 2500);

    return () => clearInterval(interval);
  }, [documents, selectedCollectionId]);

  // Handlers: Collections
  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newColName.trim()) return;
    try {
      setIsCreatingCol(true);
      await createCollection(newColName.trim(), newColDesc.trim() || undefined);
      setNewColName("");
      setNewColDesc("");
      showToast({ type: "success", title: "Collection Created", message: `Collection "${newColName}" is ready.` });
      await loadCollections();
    } catch (err: any) {
      showToast({ type: "error", title: "Error", message: "Failed to create collection." });
    } finally {
      setIsCreatingCol(false);
    }
  };

  const handleDeleteCollection = async (id: string, name: string) => {
    if (!confirm(`Delete collection "${name}"? Documents in this collection will not be deleted.`)) return;
    try {
      await deleteCollection(id);
      showToast({ type: "info", title: "Deleted", message: `Collection "${name}" removed.` });
      await loadCollections();
      if (selectedCollectionId === id) {
        setSelectedCollectionId("");
        loadDocuments();
      }
    } catch (err: any) {
      showToast({ type: "error", title: "Error", message: "Failed to delete collection." });
    }
  };

  // Handlers: File Upload
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const file = files[0];
    try {
      setIsUploading(true);
      await uploadDocument(file, selectedCollectionId || undefined);
      showToast({
        type: "success",
        title: "Paper Uploaded",
        message: `"${file.name}" uploaded and queued for processing.`,
      });
      await loadDocuments(selectedCollectionId);
      await loadCollections();
      window.dispatchEvent(new Event("kb:library-updated"));
    } catch (err: any) {
      showToast({ type: "error", title: "Upload Failed", message: err.response?.data?.detail || err.message });
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDeleteDocument = async (id: string, title: string) => {
    if (!confirm(`Delete paper "${title}" from your library?`)) return;
    try {
      await deleteDocument(id);
      showToast({ type: "info", title: "Paper Removed", message: `Deleted "${title}".` });
      await loadDocuments(selectedCollectionId);
      await loadCollections();
      window.dispatchEvent(new Event("kb:library-updated"));
    } catch (err: any) {
      showToast({ type: "error", title: "Error", message: "Failed to delete document." });
    }
  };

  const handleReprocess = async (id: string) => {
    try {
      await reprocessDocument(id);
      showToast({ type: "info", title: "Reprocessing", message: "Re-indexing document in background..." });
      await loadDocuments(selectedCollectionId);
      window.dispatchEvent(new Event("kb:library-updated"));
    } catch (err: any) {
      showToast({ type: "error", title: "Error", message: "Reprocessing failed." });
    }
  };

  // Handlers: arXiv Discovery
  const handleSearchArxiv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!arxivQuery.trim()) return;
    try {
      setIsSearchingArxiv(true);
      const results = await searchArxiv(arxivQuery.trim(), 8);
      setArxivResults(results);
      if (results.length === 0) {
        showToast({ type: "info", title: "No Results", message: "No matching arXiv preprints found." });
      }
    } catch (err: any) {
      showToast({ type: "error", title: "Search Failed", message: "Failed to fetch from arXiv API." });
    } finally {
      setIsSearchingArxiv(false);
    }
  };

  const handleImportArxiv = async (paper: ArxivPaperResult) => {
    try {
      setImportingId(paper.arxiv_id);
      const imported = await importArxivPaper(paper, importTargetCollectionId || selectedCollectionId || undefined);
      setImportedIds((prev) => new Set(prev).add(paper.arxiv_id));
      const isFullPdf = imported.content_scope !== "abstract_only";
      showToast({
        type: isFullPdf ? "success" : "info",
        title: isFullPdf ? "Full PDF Imported" : "Abstract Imported",
        message: isFullPdf
          ? `"${paper.title}" full PDF downloaded and queued for indexing.`
          : `Full PDF unavailable for "${paper.title}" — imported abstract only.`,
      });
      await loadDocuments(selectedCollectionId);
      await loadCollections();
      window.dispatchEvent(new Event("kb:library-updated"));
    } catch (err: any) {
      showToast({ type: "error", title: "Import Failed", message: "Failed to import paper." });
    } finally {
      setImportingId(null);
    }
  };

  // Filtered documents
  const filteredDocs = documents.filter((d) => {
    if (!searchDocQuery) return true;
    const q = searchDocQuery.toLowerCase();
    return d.title.toLowerCase().includes(q) || d.authors.toLowerCase().includes(q);
  });

  if (!isAuthLoading && !isAuthenticated) {
    return (
      <div style={containerStyle}>
        <div style={{ ...emptyCardStyle, margin: "60px auto", maxWidth: "460px" }}>
          <div style={{ fontSize: "2rem", marginBottom: "8px" }}>📚</div>
          <h3 style={{ fontSize: "1.1rem", fontWeight: 600, color: "#f8fafc" }}>
            Sign In to Access Your Library
          </h3>
          <p style={{ fontSize: "0.84rem", color: "#94a3b8", lineHeight: 1.5, marginTop: "6px" }}>
            Your uploaded papers, collections, and arXiv imports are private to your account.
          </p>
          <button onClick={() => openAuthModal("login")} style={{ ...primaryBtnStyle, marginTop: "18px" }}>
            Sign In
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={containerStyle}>
      {/* Compact Internal Tabs + Upload Action (title lives in TopHeader) */}
      <div style={tabContainerStyle}>
        <div style={{ display: "flex", gap: "12px" }}>
          <button
            onClick={() => setActiveTab("documents")}
            style={{
              ...tabButtonStyle,
              background: activeTab === "documents" ? "#0f172a" : "transparent",
              color: activeTab === "documents" ? "#38bdf8" : "#94a3b8",
              borderBottom: activeTab === "documents" ? "2px solid #38bdf8" : "2px solid transparent",
            }}
          >
            📄 Documents ({documents.length})
          </button>
          <button
            onClick={() => setActiveTab("discover")}
            style={{
              ...tabButtonStyle,
              background: activeTab === "discover" ? "#0f172a" : "transparent",
              color: activeTab === "discover" ? "#38bdf8" : "#94a3b8",
              borderBottom: activeTab === "discover" ? "2px solid #38bdf8" : "2px solid transparent",
            }}
          >
            🌐 Discover Papers (arXiv)
          </button>
          <button
            onClick={() => setActiveTab("collections")}
            style={{
              ...tabButtonStyle,
              background: activeTab === "collections" ? "#0f172a" : "transparent",
              color: activeTab === "collections" ? "#38bdf8" : "#94a3b8",
              borderBottom: activeTab === "collections" ? "2px solid #38bdf8" : "2px solid transparent",
            }}
          >
            📁 Collections ({collections.length})
          </button>
        </div>

        <div style={{ display: "flex", gap: "10px", alignItems: "center", paddingBottom: "6px" }}>
          <input
            id="library-file-upload"
            name="libraryFileUpload"
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept=".pdf,.docx,.txt"
            style={{ display: "none" }}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            style={primaryBtnStyle}
          >
            {isUploading ? "Uploading..." : "⬆ Upload Paper (PDF / DOCX)"}
          </button>
        </div>
      </div>

      {/* TAB 1: DOCUMENTS */}
      {activeTab === "documents" && (
        <div style={{ marginTop: "20px" }}>
          {/* Controls bar: Collection filter + Search */}
          <div style={controlsBarStyle}>
            <div style={{ display: "flex", gap: "10px", alignItems: "center", flex: 1 }}>
              <select
                id="library-collection-filter"
                name="libraryCollectionFilter"
                value={selectedCollectionId}
                onChange={(e) => {
                  setSelectedCollectionId(e.target.value);
                  loadDocuments(e.target.value);
                }}
                style={selectStyle}
              >
                <option value="">📁 All Library Documents</option>
                {collections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.document_count} {c.document_count === 1 ? "paper" : "papers"})
                  </option>
                ))}
              </select>

              <input
                id="library-doc-search"
                name="libraryDocSearch"
                type="text"
                placeholder="Search papers by title or author..."
                value={searchDocQuery}
                onChange={(e) => setSearchDocQuery(e.target.value)}
                style={{ ...searchInputStyle, flex: 1, maxWidth: "420px", minWidth: "240px" }}
              />
            </div>
          </div>

          {/* Documents Table / Grid */}
          {filteredDocs.length === 0 ? (
            <div style={emptyCardStyle}>
              <div style={{ fontSize: "2rem", marginBottom: "8px" }}>📚</div>
              <h3 style={{ fontSize: "1.1rem", fontWeight: 600, color: "#f8fafc" }}>No research papers yet</h3>
              <p style={{ fontSize: "0.85rem", color: "#94a3b8", maxWidth: "450px", marginTop: "4px" }}>
                Upload an academic paper (PDF, DOCX, TXT) or discover papers on arXiv to build your knowledge base.
              </p>
              <button
                onClick={() => fileInputRef.current?.click()}
                style={{ ...primaryBtnStyle, marginTop: "16px" }}
              >
                Upload Your First Paper
              </button>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {filteredDocs.map((doc) => {
                const isError = doc.processing_status === "error";

                return (
                  <motion.div
                    key={doc.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    style={docRowStyle}
                  >
                    <div style={{ flex: 1 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <span style={sourceTypeBadgeStyle}>
                          {getDocBadge(doc)}
                        </span>
                        {doc.source_type === "arxiv" && (
                          <span
                            style={{
                              padding: "2px 6px",
                              borderRadius: "4px",
                              fontSize: "0.66rem",
                              fontWeight: 600,
                              background:
                                doc.content_scope === "abstract_only"
                                  ? "rgba(245, 158, 11, 0.14)"
                                  : "rgba(16, 185, 129, 0.14)",
                              color: doc.content_scope === "abstract_only" ? "#fbbf24" : "#34d399",
                              border:
                                doc.content_scope === "abstract_only"
                                  ? "1px solid rgba(245, 158, 11, 0.3)"
                                  : "1px solid rgba(16, 185, 129, 0.3)",
                            }}
                            title={
                              doc.content_scope === "abstract_only"
                                ? "Only the paper abstract is indexed"
                                : "Full PDF text is indexed"
                            }
                          >
                            {doc.content_scope === "abstract_only" ? "Abstract only" : "Full PDF"}
                          </span>
                        )}
                        <h4 style={{ fontSize: "0.95rem", fontWeight: 600, color: "#f8fafc" }}>
                          {doc.title}
                        </h4>
                      </div>

                      {doc.authors && (
                        <p style={{ fontSize: "0.78rem", color: "#94a3b8", marginTop: "3px" }}>
                          Authors: {doc.authors}
                        </p>
                      )}

                      {doc.abstract && (
                        <p style={{ fontSize: "0.8rem", color: "#64748b", marginTop: "4px", lineHeight: 1.4 }}>
                          {doc.abstract.slice(0, 180)}...
                        </p>
                      )}
                    </div>

                    {/* Metadata & Status */}
                    <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
                      <div style={{ textAlign: "right" }}>
                        <div style={{ fontSize: "0.75rem", color: "#94a3b8" }}>
                          {doc.chunk_count} {doc.chunk_count === 1 ? "passage" : "passages"} indexed
                        </div>
                        <div style={getStatusBadgeStyle(doc.processing_status)}>
                          {formatStatus(doc.processing_status)}
                        </div>
                      </div>

                      {/* Actions */}
                      <div style={{ display: "flex", gap: "6px" }}>
                        {isError && (
                          <button
                            onClick={() => handleReprocess(doc.id)}
                            style={actionBtnStyle}
                            title="Retry ingestion"
                          >
                            🔄 Retry
                          </button>
                        )}
                        <button
                          onClick={() => handleDeleteDocument(doc.id, doc.title)}
                          style={{ ...actionBtnStyle, color: "#f43f5e" }}
                          title="Delete paper"
                        >
                          🗑
                        </button>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: DISCOVER PAPERS (ARXIV) */}
      {activeTab === "discover" && (
        <div style={{ marginTop: "20px" }}>
          <form onSubmit={handleSearchArxiv} style={{ display: "flex", gap: "10px", marginBottom: "20px", flexWrap: "wrap" }}>
            <input
              id="discover-arxiv-query"
              name="discoverArxivQuery"
              type="text"
              placeholder="Search arXiv preprints (e.g., 'Graph RAG retrieval', 'Mamba attention', 'Quantum Qubit')..."
              value={arxivQuery}
              onChange={(e) => setArxivQuery(e.target.value)}
              style={{ ...searchInputStyle, flex: 1, minWidth: "240px", padding: "12px 16px" }}
            />
            <select
              id="discover-target-collection"
              name="discoverTargetCollection"
              value={importTargetCollectionId}
              onChange={(e) => setImportTargetCollectionId(e.target.value)}
              style={{ ...selectStyle, padding: "0 12px" }}
              title="Collection to import selected papers into"
            >
              <option value="">Import to: All Library</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  Import to: {c.name}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={isSearchingArxiv}
              style={{ ...primaryBtnStyle, padding: "0 24px" }}
            >
              {isSearchingArxiv ? "Searching arXiv..." : "Search arXiv"}
            </button>
          </form>

          {arxivResults.length === 0 ? (
            <div style={emptyCardStyle}>
              <div style={{ fontSize: "2rem", marginBottom: "8px" }}>🌐</div>
              <h3 style={{ fontSize: "1.1rem", fontWeight: 600, color: "#f8fafc" }}>Search & Import arXiv Research</h3>
              <p style={{ fontSize: "0.85rem", color: "#94a3b8", maxWidth: "450px", marginTop: "4px" }}>
                Search millions of scientific preprints on arXiv and import papers directly into your research library with one click.
              </p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {arxivResults.map((paper) => (
                <div key={paper.arxiv_id} style={arxivCardStyle}>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <span style={{ ...sourceTypeBadgeStyle, background: "rgba(168, 85, 247, 0.15)", color: "#c084fc" }}>
                        arXiv:{paper.arxiv_id}
                      </span>
                      <h4 style={{ fontSize: "0.98rem", fontWeight: 600, color: "#f8fafc" }}>
                        {paper.title}
                      </h4>
                    </div>

                    <p style={{ fontSize: "0.78rem", color: "#94a3b8", marginTop: "4px" }}>
                      {paper.authors.slice(0, 5).join(", ")} {paper.authors.length > 5 ? "et al." : ""}
                      {paper.published_at ? ` · ${new Date(paper.published_at).toLocaleDateString()}` : ""}
                    </p>

                    <p style={{ fontSize: "0.82rem", color: "#cbd5e1", marginTop: "6px", lineHeight: 1.45 }}>
                      {paper.abstract.slice(0, 280)}...
                    </p>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "8px", alignItems: "flex-end" }}>
                    <button
                      onClick={() => handleImportArxiv(paper)}
                      disabled={importingId === paper.arxiv_id || importedIds.has(paper.arxiv_id)}
                      style={{
                        ...importBtnStyle,
                        opacity: importedIds.has(paper.arxiv_id) ? 0.65 : 1,
                        cursor: importedIds.has(paper.arxiv_id) ? "default" : "pointer",
                      }}
                    >
                      {importedIds.has(paper.arxiv_id)
                        ? "✓ Imported"
                        : importingId === paper.arxiv_id
                          ? "Importing..."
                          : "+ Import to Library"}
                    </button>
                    <a
                      href={paper.pdf_url}
                      target="_blank"
                      rel="noreferrer"
                      style={{ fontSize: "0.75rem", color: "#38bdf8", textDecoration: "none" }}
                    >
                      View on arXiv ↗
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: COLLECTIONS */}
      {activeTab === "collections" && (
        <div style={{ marginTop: "20px" }}>
          {/* Create Collection Card */}
          <form onSubmit={handleCreateCollection} style={createColCardStyle}>
            <h3 style={{ fontSize: "1rem", fontWeight: 600, color: "#f8fafc", marginBottom: "12px" }}>
              + Create New Research Collection
            </h3>
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <input
                id="new-collection-name"
                name="newCollectionName"
                type="text"
                placeholder="Collection Name (e.g. 'Quantum Error Correction')"
                value={newColName}
                onChange={(e) => setNewColName(e.target.value)}
                required
                style={{ ...searchInputStyle, flex: 1, minWidth: "260px" }}
              />
              <input
                id="new-collection-desc"
                name="newCollectionDesc"
                type="text"
                placeholder="Description (optional)"
                value={newColDesc}
                onChange={(e) => setNewColDesc(e.target.value)}
                style={{ ...searchInputStyle, flex: 2, minWidth: "300px" }}
              />
              <button
                type="submit"
                disabled={isCreatingCol}
                style={primaryBtnStyle}
              >
                {isCreatingCol ? "Creating..." : "Create Collection"}
              </button>
            </div>
          </form>

          {/* Collections Grid */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: "16px", marginTop: "20px" }}>
            {collections.map((c) => (
              <div key={c.id} style={collectionCardStyle}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <span style={{ fontSize: "1.3rem" }}>📁</span>
                    <h4 style={{ fontSize: "1.05rem", fontWeight: 600, color: "#f8fafc" }}>
                      {c.name}
                    </h4>
                  </div>
                  <button
                    onClick={() => handleDeleteCollection(c.id, c.name)}
                    style={{ background: "transparent", border: "none", color: "#64748b", cursor: "pointer", fontSize: "0.9rem" }}
                    title="Delete collection"
                  >
                    ✕
                  </button>
                </div>

                <p style={{ fontSize: "0.82rem", color: "#94a3b8", marginTop: "8px", minHeight: "36px", lineHeight: 1.4 }}>
                  {c.description || "No description provided."}
                </p>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "14px", paddingTop: "10px", borderTop: "1px solid #1e293b" }}>
                  <span style={{ fontSize: "0.78rem", color: "#38bdf8", fontWeight: 600 }}>
                    {c.document_count} {c.document_count === 1 ? "paper" : "papers"}
                  </span>
                  <button
                    onClick={() => {
                      setSelectedCollectionId(c.id);
                      setActiveTab("documents");
                      loadDocuments(c.id);
                    }}
                    style={{ ...actionBtnStyle, color: "#38bdf8", padding: "4px 10px" }}
                  >
                    View Papers →
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

function formatStatus(status: string): string {
  switch (status) {
    case "uploaded":
      return "Queued";
    case "extracting_text":
      return "Reading paper...";
    case "chunking":
      return "Organizing content...";
    case "indexing_vectors":
      return "Indexing for search...";
    case "extracting_knowledge":
      return "Mapping concepts...";
    case "ready":
      return "Ready";
    case "error":
      return "Failed";
    default:
      return "Processing";
  }
}

function getStatusBadgeStyle(status: string): React.CSSProperties {
  const base: React.CSSProperties = {
    display: "inline-block",
    padding: "3px 8px",
    borderRadius: "12px",
    fontSize: "0.72rem",
    fontWeight: 600,
    marginTop: "2px",
  };

  switch (status) {
    case "ready":
      return { ...base, background: "rgba(16, 185, 129, 0.12)", color: "#10b981", border: "1px solid rgba(16, 185, 129, 0.25)" };
    case "error":
      return { ...base, background: "rgba(244, 63, 94, 0.12)", color: "#f43f5e", border: "1px solid rgba(244, 63, 94, 0.25)" };
    default:
      return { ...base, background: "rgba(56, 189, 248, 0.12)", color: "#38bdf8", border: "1px solid rgba(56, 189, 248, 0.25)" };
  }
}

const containerStyle: React.CSSProperties = {
  padding: "14px 32px 24px",
  maxWidth: "1400px",
  margin: "0 auto",
  color: "#f8fafc",
};

const tabContainerStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: "12px",
  borderBottom: "1px solid #1e293b",
  paddingBottom: "0",
};

const tabButtonStyle: React.CSSProperties = {
  padding: "10px 18px",
  borderRadius: "8px 8px 0 0",
  border: "none",
  fontWeight: 600,
  fontSize: "0.85rem",
  cursor: "pointer",
  transition: "all 0.15s ease",
};

const controlsBarStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  marginBottom: "16px",
  gap: "12px",
};

const selectStyle: React.CSSProperties = {
  padding: "8px 12px",
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "8px",
  color: "#f8fafc",
  fontSize: "0.82rem",
  outline: "none",
};

const searchInputStyle: React.CSSProperties = {
  padding: "8px 14px",
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "8px",
  color: "#f8fafc",
  fontSize: "0.82rem",
  outline: "none",
};

const primaryBtnStyle: React.CSSProperties = {
  background: "#0284c7",
  color: "#ffffff",
  border: "none",
  borderRadius: "8px",
  padding: "10px 18px",
  fontWeight: 600,
  fontSize: "0.85rem",
  cursor: "pointer",
  boxShadow: "0 4px 14px rgba(2, 132, 199, 0.3)",
};

const emptyCardStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px dashed #1e293b",
  borderRadius: "12px",
  padding: "48px 24px",
  textAlign: "center",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
};

const docRowStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "10px",
  padding: "16px 20px",
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: "20px",
};

const sourceTypeBadgeStyle: React.CSSProperties = {
  padding: "2px 6px",
  borderRadius: "4px",
  fontSize: "0.68rem",
  fontWeight: 700,
  background: "rgba(56, 189, 248, 0.15)",
  color: "#38bdf8",
};

const actionBtnStyle: React.CSSProperties = {
  background: "rgba(255, 255, 255, 0.05)",
  border: "1px solid #1e293b",
  borderRadius: "6px",
  padding: "6px 10px",
  color: "#94a3b8",
  fontSize: "0.8rem",
  cursor: "pointer",
};

const arxivCardStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "10px",
  padding: "18px 20px",
  display: "flex",
  justifyContent: "space-between",
  alignItems: "flex-start",
  gap: "20px",
};

const importBtnStyle: React.CSSProperties = {
  background: "rgba(16, 185, 129, 0.15)",
  border: "1px solid rgba(16, 185, 129, 0.3)",
  color: "#10b981",
  borderRadius: "6px",
  padding: "8px 14px",
  fontSize: "0.8rem",
  fontWeight: 600,
  cursor: "pointer",
  whiteSpace: "nowrap",
};

const createColCardStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "10px",
  padding: "18px 20px",
};

const collectionCardStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "10px",
  padding: "18px",
};

export default LibraryPage;
