import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, ExternalLink, Plus, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { AppLayout } from "../components/layout/AppLayout";
import { Card, CardHeader } from "../components/ui/Card";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { ErrorBanner, LoadingSpinner, SuccessBanner } from "../components/ui/Feedback";
import { useAuth } from "../context/AuthContext";
import { api } from "../lib/api";
import type { AIProviderType, FullSettingsResponse, TicketPriority } from "../types";

type TabId = "profile" | "ai" | "categories" | "handoff" | "knowledge";

export function SettingsPage() {
  const { refreshWorkspace } = useAuth();
  const [tab, setTab] = useState<TabId>("profile");
  const [data, setData] = useState<FullSettingsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Profile state
  const [profile, setProfile] = useState({
    name: "",
    slug: "",
    support_email: "",
    company_description: "",
    welcome_message: "",
  });

  // AI config state
  const [aiConfig, setAiConfig] = useState({
    ai_provider: "openai" as AIProviderType,
    ai_model: "gpt-4o-mini",
    embedding_model: "text-embedding-3-small",
    system_prompt: "",
    temperature: 0.1,
    confidence_threshold: 0.65,
    top_k: 5,
    auto_escalate_low_confidence: true,
  });

  // Handoff state
  const [handoff, setHandoff] = useState({
    keywordsText: "",
    handoff_message: "",
    escalation_sla_minutes: 30,
    default_assignee_email: "",
  });

  // New Category state
  const [newCat, setNewCat] = useState({
    name: "",
    description: "",
    default_priority: "medium" as TicketPriority,
  });

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getSettings();
      setData(res);
      setProfile({
        name: res.workspace.name,
        slug: res.workspace.slug,
        support_email: res.workspace.support_email,
        company_description: res.workspace.company_description,
        welcome_message: res.workspace.welcome_message,
      });
      setAiConfig({
        ai_provider: res.settings.ai_provider,
        ai_model: res.settings.ai_model,
        embedding_model: res.settings.embedding_model,
        system_prompt: res.settings.system_prompt,
        temperature: res.settings.temperature,
        confidence_threshold: res.settings.confidence_threshold,
        top_k: res.settings.top_k,
        auto_escalate_low_confidence: res.settings.auto_escalate_low_confidence,
      });
      setHandoff({
        keywordsText: res.settings.escalation_keywords.join(", "),
        handoff_message: res.settings.handoff_message,
        escalation_sla_minutes: res.settings.escalation_sla_minutes,
        default_assignee_email: res.settings.default_assignee_email,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await api.updateProfile(profile);
      await refreshWorkspace();
      await loadSettings();
      setSuccess("Business profile saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update profile.");
    } finally {
      setSaving(false);
    }
  }

  async function saveAI(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await api.updateAIConfig(aiConfig);
      await loadSettings();
      setSuccess("AI configuration updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update AI settings.");
    } finally {
      setSaving(false);
    }
  }

  async function saveHandoff(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const keywords = handoff.keywordsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      await api.updateHandoff({
        escalation_keywords: keywords,
        handoff_message: handoff.handoff_message,
        escalation_sla_minutes: handoff.escalation_sla_minutes,
        default_assignee_email: handoff.default_assignee_email,
      });
      await loadSettings();
      setSuccess("Human handoff preferences saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update handoff preferences.");
    } finally {
      setSaving(false);
    }
  }

  async function addCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!newCat.name.trim()) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await api.createCategory(newCat);
      setNewCat({ name: "", description: "", default_priority: "medium" });
      await loadSettings();
      setSuccess("Support category added.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create category.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleCategory(id: string, is_active: boolean) {
    try {
      await api.updateCategory(id, { is_active });
      await loadSettings();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update category.");
    }
  }

  async function removeCategory(id: string) {
    try {
      await api.deleteCategory(id);
      await loadSettings();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete category.");
    }
  }

  async function handleReindexAll() {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await api.reindexAllDocuments();
      const failedCount = res.filter((d) => d.status === "failed").length;
      if (failedCount > 0) {
        setError(`Re-indexed ${res.length} documents, but ${failedCount} failed. Check Knowledge Base for details.`);
      } else {
        setSuccess(`Re-indexed all ${res.length} document(s) successfully.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to re-index documents.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSeedDemo() {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await api.seedDemoData();
      setSuccess(res.seeded ? "Sample demo data loaded (clearly tagged DEMO)." : (res.message ?? "Demo data already loaded."));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load demo data.");
    } finally {
      setSaving(false);
    }
  }

  async function handleClearDemo() {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await api.clearDemoData();
      setSuccess(`Removed ${res.deleted_tickets} demo ticket(s) and ${res.deleted_documents} demo document(s).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to clear demo data.");
    } finally {
      setSaving(false);
    }
  }

  const tabs: { id: TabId; label: string }[] = [
    { id: "profile", label: "Business Profile" },
    { id: "ai", label: "AI Configuration" },
    { id: "categories", label: "Support Categories" },
    { id: "handoff", label: "Human Handoff" },
    { id: "knowledge", label: "Knowledge & Demo Data" },
  ];

  return (
    <AppLayout title="Workspace Settings" subtitle="Configure business identity, AI grounding, escalation rules, and categories">
      {loading ? (
        <LoadingSpinner label="Loading workspace settings..." />
      ) : (
        <div className="space-y-5">
          {success && <SuccessBanner message={success} />}
          {error && <ErrorBanner message={error} onRetry={() => void loadSettings()} />}

          <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  setTab(t.id);
                  setSuccess(null);
                  setError(null);
                }}
                className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                  tab === t.id
                    ? "bg-slate-900 text-white"
                    : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === "profile" && (
            <Card>
              <CardHeader
                title="Business Profile & Customer Portal"
                subtitle="Controls branding on your public customer-facing chat portal"
                action={
                  profile.slug && (
                    <a
                      href={`/chat/${profile.slug}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700"
                    >
                      Open /chat/{profile.slug}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )
                }
              />
              <form onSubmit={saveProfile} className="space-y-4 p-5 max-w-2xl">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Business Name</label>
                    <input
                      type="text"
                      required
                      value={profile.name}
                      onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Public Chat Slug</label>
                    <input
                      type="text"
                      required
                      pattern="^[a-z0-9-]+$"
                      value={profile.slug}
                      onChange={(e) => setProfile({ ...profile, slug: e.target.value.toLowerCase() })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Support Contact Email</label>
                  <input
                    type="email"
                    value={profile.support_email}
                    onChange={(e) => setProfile({ ...profile, support_email: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Company Description</label>
                  <textarea
                    rows={2}
                    value={profile.company_description}
                    onChange={(e) => setProfile({ ...profile, company_description: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Customer Portal Welcome Message</label>
                  <textarea
                    rows={2}
                    value={profile.welcome_message}
                    onChange={(e) => setProfile({ ...profile, welcome_message: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <Button type="submit" loading={saving}>
                  Save Profile
                </Button>
              </form>
            </Card>
          )}

          {tab === "ai" && data && (
            <Card>
              <CardHeader
                title="AI Agent & Grounding Configuration"
                subtitle="API keys are stored securely on the backend and never exposed to the browser"
              />
              <form onSubmit={saveAI} className="space-y-4 p-5 max-w-2xl">
                <div className="flex flex-wrap gap-2">
                  {Object.entries(data.provider_status).map(([prov, ready]) => (
                    <Badge key={prov} tone={ready ? "emerald" : "slate"}>
                      {prov}: {ready ? "Backend Key Configured" : "Key Not Set"}
                    </Badge>
                  ))}
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">AI Provider</label>
                    <select
                      value={aiConfig.ai_provider}
                      onChange={(e) => {
                        const prov = e.target.value as AIProviderType;
                        setAiConfig({
                          ...aiConfig,
                          ai_provider: prov,
                          ai_model: prov === "gemini" ? "gemini-2.5-flash" : "gpt-4o-mini",
                          embedding_model: prov === "gemini" ? "gemini-embedding-001" : "text-embedding-3-small",
                        });
                      }}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                    >
                      <option value="openai">OpenAI</option>
                      <option value="gemini">Google Gemini</option>
                      <option value="openai_compatible">OpenAI-Compatible</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Chat Model</label>
                    <input
                      type="text"
                      required
                      value={aiConfig.ai_model}
                      onChange={(e) => setAiConfig({ ...aiConfig, ai_model: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Embedding Model</label>
                    <input
                      type="text"
                      required
                      value={aiConfig.embedding_model}
                      onChange={(e) => setAiConfig({ ...aiConfig, embedding_model: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">System Instructions</label>
                  <textarea
                    rows={3}
                    required
                    value={aiConfig.system_prompt}
                    onChange={(e) => setAiConfig({ ...aiConfig, system_prompt: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Confidence Threshold ({aiConfig.confidence_threshold.toFixed(2)})
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={aiConfig.confidence_threshold}
                      onChange={(e) =>
                        setAiConfig({ ...aiConfig, confidence_threshold: parseFloat(e.target.value) })
                      }
                      className="w-full accent-indigo-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Temperature ({aiConfig.temperature.toFixed(1)})
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.1}
                      value={aiConfig.temperature}
                      onChange={(e) => setAiConfig({ ...aiConfig, temperature: parseFloat(e.target.value) })}
                      className="w-full accent-indigo-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Retrieved Chunks (Top K)</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={aiConfig.top_k}
                      onChange={(e) => setAiConfig({ ...aiConfig, top_k: parseInt(e.target.value, 10) || 5 })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={aiConfig.auto_escalate_low_confidence}
                    onChange={(e) =>
                      setAiConfig({ ...aiConfig, auto_escalate_low_confidence: e.target.checked })
                    }
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  Automatically escalate to a human agent when retrieval similarity or AI confidence falls below threshold
                </label>

                <Button type="submit" loading={saving}>
                  Save AI Configuration
                </Button>
              </form>
            </Card>
          )}

          {tab === "categories" && data && (
            <div className="grid gap-6 lg:grid-cols-12">
              <Card className="lg:col-span-5">
                <CardHeader title="Add Support Category" subtitle="Used in ticket routing and customer portal" />
                <form onSubmit={addCategory} className="space-y-3.5 p-5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Category Name</label>
                    <input
                      type="text"
                      required
                      value={newCat.name}
                      onChange={(e) => setNewCat({ ...newCat, name: e.target.value })}
                      placeholder="e.g., Enterprise Security"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                    <input
                      type="text"
                      value={newCat.description}
                      onChange={(e) => setNewCat({ ...newCat, description: e.target.value })}
                      placeholder="SOC2, SSO, compliance requests"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Default Priority</label>
                    <select
                      value={newCat.default_priority}
                      onChange={(e) =>
                        setNewCat({ ...newCat, default_priority: e.target.value as TicketPriority })
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                    >
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                      <option value="urgent">Urgent</option>
                    </select>
                  </div>
                  <Button type="submit" size="sm" loading={saving}>
                    <Plus className="h-3.5 w-3.5" />
                    Add Category
                  </Button>
                </form>
              </Card>

              <Card className="lg:col-span-7">
                <CardHeader title={`Categories (${data.categories.length})`} />
                <div className="divide-y divide-slate-100">
                  {data.categories.map((cat) => (
                    <div key={cat.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-slate-900">{cat.name}</span>
                          <Badge tone={cat.is_active ? "emerald" : "slate"}>
                            {cat.is_active ? "Active" : "Disabled"}
                          </Badge>
                          <Badge tone="blue">{cat.default_priority}</Badge>
                        </div>
                        {cat.description && <p className="mt-0.5 text-xs text-slate-500">{cat.description}</p>}
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void toggleCategory(cat.id, !cat.is_active)}
                        >
                          {cat.is_active ? "Disable" : "Enable"}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void removeCategory(cat.id)}
                          aria-label={`Delete ${cat.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          )}

          {tab === "handoff" && (
            <Card>
              <CardHeader
                title="Human Handoff Preferences"
                subtitle="Configure keyword triggers, fallback messaging, and SLA targets"
              />
              <form onSubmit={saveHandoff} className="space-y-4 p-5 max-w-2xl">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Instant Escalation Keywords (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={handoff.keywordsText}
                    onChange={(e) => setHandoff({ ...handoff, keywordsText: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Fallback Handoff Message</label>
                  <textarea
                    rows={3}
                    required
                    value={handoff.handoff_message}
                    onChange={(e) => setHandoff({ ...handoff, handoff_message: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Escalation SLA Target (minutes)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={1440}
                      value={handoff.escalation_sla_minutes}
                      onChange={(e) =>
                        setHandoff({
                          ...handoff,
                          escalation_sla_minutes: parseInt(e.target.value, 10) || 30,
                        })
                      }
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Default Human Assignee Email
                    </label>
                    <input
                      type="email"
                      value={handoff.default_assignee_email}
                      onChange={(e) => setHandoff({ ...handoff, default_assignee_email: e.target.value })}
                      placeholder="oncall@company.com"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <Button type="submit" loading={saving}>
                  Save Handoff Preferences
                </Button>
              </form>
            </Card>
          )}

          {tab === "knowledge" && (
            <div className="grid gap-6 md:grid-cols-2">
              <Card>
                <CardHeader
                  title="Knowledge Base Operations"
                  subtitle="Manage document chunking and embedding refreshes"
                />
                <div className="space-y-4 p-5 text-sm text-slate-600">
                  <p>
                    Re-index all workspace documents whenever you change your embedding model in AI Configuration.
                  </p>
                  <div className="flex flex-wrap gap-2.5">
                    <Button variant="outline" size="sm" loading={saving} onClick={() => void handleReindexAll()}>
                      <RefreshCw className="h-3.5 w-3.5" />
                      Re-index All Documents
                    </Button>
                    <Link
                      to="/knowledge"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      Open Knowledge Base
                    </Link>
                  </div>
                </div>
              </Card>

              <Card>
                <CardHeader
                  title="Sample Demo Data (Clearly Labeled)"
                  subtitle="Optional evaluation dataset flagged with is_demo = true"
                />
                <div className="space-y-4 p-5 text-sm text-slate-600">
                  <p>
                    Demo records are explicitly marked with a <Badge tone="amber">DEMO</Badge> badge across
                    tickets and documents so they are never confused with real customer conversations.
                  </p>
                  <div className="flex flex-wrap gap-2.5">
                    <Button variant="outline" size="sm" loading={saving} onClick={() => void handleSeedDemo()}>
                      <Sparkles className="h-3.5 w-3.5" />
                      Load Sample Demo Data
                    </Button>
                    <Button variant="danger" size="sm" loading={saving} onClick={() => void handleClearDemo()}>
                      <Trash2 className="h-3.5 w-3.5" />
                      Clear All Demo Data
                    </Button>
                  </div>
                </div>
              </Card>
            </div>
          )}
        </div>
      )}
    </AppLayout>
  );
}
