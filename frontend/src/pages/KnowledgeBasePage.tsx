import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  FileText,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { AppLayout } from "../components/layout/AppLayout";
import { Card, CardHeader } from "../components/ui/Card";
import { Badge, DocumentStatusBadge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { EmptyState, ErrorBanner, LoadingSpinner, SuccessBanner } from "../components/ui/Feedback";
import { api } from "../lib/api";
import { formatBytes, formatRelativeTime } from "../lib/format";
import type { KnowledgeDocument, RetrievedChunk } from "../types";

export function KnowledgeBasePage() {
  const [docs, setDocs] = useState<KnowledgeDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [customTitle, setCustomTitle] = useState("");
  const [uploading, setUploading] = useState(false);
  const [busyDocId, setBusyDocId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [testQuery, setTestQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [retrieved, setRetrieved] = useState<RetrievedChunk[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.getDocuments();
      setDocs(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load documents.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDocuments();
  }, [loadDocuments]);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile) return;
    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      const result = await api.uploadDocument(selectedFile, customTitle);
      if (result.status === "indexed") {
        setNotice(`"${result.title}" indexed into ${result.chunk_count} searchable chunks.`);
      } else if (result.status === "failed") {
        setError(`"${result.title}" could not be indexed: ${result.error_message}`);
      }
      setSelectedFile(null);
      setCustomTitle("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      await loadDocuments();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Document upload failed.");
    } finally {
      setUploading(false);
    }
  }

  async function handleReindex(docId: string) {
    setBusyDocId(docId);
    setError(null);
    setNotice(null);
    try {
      const result = await api.reindexDocument(docId);
      if (result.status === "indexed") {
        setNotice(`Re-indexed "${result.title}" (${result.chunk_count} chunks).`);
      } else {
        setError(`Re-indexing failed for "${result.title}": ${result.error_message}`);
      }
      await loadDocuments();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to re-index document.");
    } finally {
      setBusyDocId(null);
    }
  }

  async function handleDelete(doc: KnowledgeDocument) {
    if (!window.confirm(`Delete "${doc.title}" and all its indexed vector chunks?`)) return;
    setBusyDocId(doc.id);
    setError(null);
    try {
      await api.deleteDocument(doc.id);
      setNotice(`Deleted "${doc.title}".`);
      await loadDocuments();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete document.");
    } finally {
      setBusyDocId(null);
    }
  }

  async function handleTestSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!testQuery.trim()) return;
    setSearching(true);
    setSearchError(null);
    try {
      const res = await api.testRetrieval(testQuery.trim(), 5);
      setRetrieved(res.chunks);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : "Vector retrieval failed.");
    } finally {
      setSearching(false);
    }
  }

  return (
    <AppLayout
      title="Knowledge Base"
      subtitle="Upload PDF, TXT, or Markdown docs to power grounded RAG responses"
      actions={
        <Button variant="outline" size="sm" onClick={() => void loadDocuments()}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      }
    >
      <div className="space-y-6">
        {notice && <SuccessBanner message={notice} />}
        {error && <ErrorBanner message={error} onRetry={() => void loadDocuments()} />}

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Upload Panel */}
          <Card className="lg:col-span-5">
            <CardHeader
              title="Upload Document"
              subtitle="Supports .pdf, .txt, and .md files up to 10 MB"
            />
            <form onSubmit={handleUpload} className="space-y-4 p-5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Document Title (optional)
                </label>
                <input
                  type="text"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="e.g., Enterprise SLA & Refund Policy"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div
                onClick={() => fileInputRef.current?.click()}
                className="cursor-pointer rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/70 p-6 text-center hover:border-indigo-400 hover:bg-indigo-50/30 transition-colors"
              >
                <Upload className="mx-auto h-6 w-6 text-indigo-600" />
                <p className="mt-2 text-sm font-medium text-slate-800">
                  {selectedFile ? selectedFile.name : "Choose a PDF, TXT, or Markdown file"}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {selectedFile
                    ? `${formatBytes(selectedFile.size)} selected`
                    : "Extracted text will be chunked and embedded via your configured provider."}
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.txt,.md"
                  className="hidden"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                />
              </div>

              <Button type="submit" className="w-full" disabled={!selectedFile} loading={uploading}>
                Upload & Index Document
              </Button>
            </form>
          </Card>

          {/* Semantic Search Test Console */}
          <Card className="lg:col-span-7">
            <CardHeader
              title="Test Vector Retrieval"
              subtitle="Verify which knowledge chunks match a customer query before going live"
            />
            <div className="p-5 space-y-4">
              <form onSubmit={handleTestSearch} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={testQuery}
                    onChange={(e) => setTestQuery(e.target.value)}
                    placeholder="e.g., How do I rotate API keys without downtime?"
                    className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <Button type="submit" loading={searching} disabled={!testQuery.trim()}>
                  Search
                </Button>
              </form>

              {searchError && <ErrorBanner message={searchError} />}

              {retrieved === null ? (
                <p className="rounded-lg border border-slate-100 bg-slate-50 p-4 text-xs text-slate-500">
                  Run a query above to inspect top pgvector cosine-similarity matches and chunk excerpts.
                </p>
              ) : retrieved.length === 0 ? (
                <p className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                  No indexed chunks matched your query. Ensure at least one document has status{" "}
                  <span className="font-semibold">Indexed</span>.
                </p>
              ) : (
                <div className="max-h-64 space-y-2.5 overflow-y-auto pr-1">
                  {retrieved.map((chunk) => (
                    <div
                      key={chunk.chunk_id}
                      className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2 font-medium text-slate-900">
                        <span>
                          {chunk.document_title} <span className="text-slate-400">({chunk.filename})</span>
                        </span>
                        <Badge tone={chunk.similarity >= 0.65 ? "emerald" : "amber"}>
                          Similarity {(chunk.similarity * 100).toFixed(1)}%
                        </Badge>
                      </div>
                      <p className="mt-1.5 whitespace-pre-wrap text-slate-600 leading-relaxed">
                        {chunk.content}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>
        </div>

        {/* Documents Table */}
        <Card>
          <CardHeader
            title={`Indexed Documents (${docs.length})`}
            subtitle="Failed documents display exact extraction or embedding errors and are excluded from AI retrieval"
          />
          {loading ? (
            <LoadingSpinner label="Loading knowledge base..." />
          ) : docs.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<BookOpen className="h-5 w-5" />}
                title="Knowledge base is empty"
                description="Upload your product docs, FAQs, or policies above. Until at least one document is indexed, the AI agent will honestly escalate customer questions to human support."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Document</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Size</th>
                    <th className="px-4 py-3">Chunks</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Updated</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {docs.map((doc) => (
                    <tr key={doc.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3.5">
                        <div className="flex items-start gap-2.5">
                          <FileText className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-medium text-slate-900">{doc.title}</span>
                              {doc.is_demo && <Badge tone="amber">DEMO</Badge>}
                            </div>
                            <p className="text-xs text-slate-500">{doc.filename}</p>
                            {doc.status === "failed" && doc.error_message && (
                              <p className="mt-1 flex items-start gap-1 text-xs text-rose-600">
                                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                <span>{doc.error_message}</span>
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs uppercase text-slate-600">{doc.file_type}</td>
                      <td className="px-4 py-3.5 text-xs text-slate-600">{formatBytes(doc.file_size)}</td>
                      <td className="px-4 py-3.5 text-xs font-medium text-slate-800">{doc.chunk_count}</td>
                      <td className="px-4 py-3.5">
                        <DocumentStatusBadge status={doc.status} />
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-500">
                        {formatRelativeTime(doc.updated_at)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            loading={busyDocId === doc.id}
                            onClick={() => void handleReindex(doc.id)}
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            Re-index
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busyDocId === doc.id}
                            onClick={() => void handleDelete(doc)}
                            aria-label={`Delete ${doc.title}`}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </AppLayout>
  );
}
